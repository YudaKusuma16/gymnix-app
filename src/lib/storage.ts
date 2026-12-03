/**
 * Supabase Storage Integration for Gymnix
 * Reference: arsitektur_full_fitness_tracking_expo_supabase.md (Section 7.6)
 */

import { supabase } from '@/lib/supabase';

export type StorageBucket = 'avatars' | 'progress-photos' | 'user-attachments';

export interface UploadResult {
  path: string;
  url: string | null;
  error: Error | null;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToArrayBuffer(rawBase64: string): ArrayBuffer {
  const cleaned = rawBase64
    .replace(/^data:[^;]+;base64,/, '')
    .replace(/[^A-Za-z0-9+/=]/g, '');

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const byteLength = Math.floor((cleaned.length * 3) / 4) - padding;
  const bytes = new Uint8Array(Math.max(0, byteLength));

  let p = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const e1 = BASE64_CHARS.indexOf(cleaned[i]);
    const e2 = BASE64_CHARS.indexOf(cleaned[i + 1]);
    const e3 = cleaned[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 2]);
    const e4 = cleaned[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 3]);

    if (e1 < 0 || e2 < 0) break;

    const triple = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
    if (p < byteLength) bytes[p++] = (triple >> 16) & 255;
    if (p < byteLength) bytes[p++] = (triple >> 8) & 255;
    if (p < byteLength) bytes[p++] = triple & 255;
  }

  return bytes.buffer;
}

async function readLocalUriAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  if (uri.startsWith('data:')) {
    return base64ToArrayBuffer(uri);
  }

  // 1. Try standard fetch() first (works across Web & modern Expo/React Native)
  try {
    const response = await fetch(uri);
    const buffer = await response.arrayBuffer();
    if (buffer && buffer.byteLength > 0) {
      return buffer;
    }
  } catch {
    // Fall through to XMLHttpRequest fallback
  }

  // 2. Fallback to XMLHttpRequest
  return await new Promise<ArrayBuffer>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      if (xhr.response && (xhr.response as ArrayBuffer).byteLength > 0) {
        resolve(xhr.response as ArrayBuffer);
      } else {
        reject(new Error('Empty response reading local file'));
      }
    };
    xhr.onerror = () => reject(new Error('Failed to read local file URI'));
    xhr.responseType = 'arraybuffer';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

/**
 * Upload a local file (e.g. from expo-image-picker file:// uri or base64) to a Supabase Storage bucket.
 */
export async function uploadFile(
  bucket: StorageBucket,
  path: string,
  localUri: string,
  options?: {
    contentType?: string;
    upsert?: boolean;
    base64?: string;
  }
): Promise<UploadResult> {
  try {
    // Deduce content type from uri or fallback
    const contentType =
      options?.contentType ||
      (localUri.endsWith('.png') ? 'image/png' : 'image/jpeg');

    const arrayBuffer = options?.base64
      ? base64ToArrayBuffer(options.base64)
      : await readLocalUriAsArrayBuffer(localUri);
    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
      return { path: '', url: null, error: new Error('Image file is empty (0 bytes)') };
    }

    // 2. Upload to Supabase Storage
    const { data, error } = await supabase.storage.from(bucket).upload(path, arrayBuffer, {
      contentType,
      upsert: options?.upsert ?? true,
    });

    if (error) {
      console.error(`[Storage] Upload error to bucket "${bucket}":`, error.message);
      return { path: '', url: null, error };
    }

    // 3. Resolve URL
    let publicUrl: string | null = null;
    if (bucket === 'avatars') {
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path);
      publicUrl = urlData.publicUrl;
    }

    return {
      path: data.path,
      url: publicUrl,
      error: null,
    };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error(`[Storage] Unexpected error during upload to "${bucket}":`, error.message);
    return { path: '', url: null, error };
  }
}

/**
 * Get Public URL for public bucket files (e.g. avatars)
 */
export function getPublicUrl(bucket: StorageBucket, path: string): string {
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Get Signed URL for private bucket files (e.g. progress-photos)
 */
export async function getSignedUrl(
  bucket: StorageBucket,
  path: string,
  expiresInSeconds: number = 3600
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);

  if (error) {
    console.error(`[Storage] Error generating signed URL for "${path}":`, error.message);
    return null;
  }

  return data.signedUrl;
}

/**
 * Delete a file from a Supabase Storage bucket
 */
export async function deleteFile(bucket: StorageBucket, path: string): Promise<boolean> {
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) {
    console.error(`[Storage] Error deleting file "${path}":`, error.message);
    return false;
  }
  return true;
}

/**
 * High-level helper: Upload user avatar to avatars bucket
 * Uses standard path: <userId>/avatar_<timestamp>.jpg
 */
export async function uploadAvatar(
  userId: string,
  localUri: string,
  base64?: string
): Promise<{ path: string; publicUrl: string; error?: string } | null> {
  const ext = localUri.split('?')[0].split('.').pop()?.toLowerCase() || 'jpg';
  const cleanExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  const path = `${userId}/avatar_${Date.now()}.${cleanExt}`;

  const result = await uploadFile('avatars', path, localUri, {
    contentType: `image/${cleanExt === 'jpg' ? 'jpeg' : cleanExt}`,
    upsert: true,
    base64,
  });

  if (result.error || !result.url) {
    return {
      path: '',
      publicUrl: '',
      error: result.error?.message || 'Upload failed',
    };
  }

  return {
    path: result.path,
    publicUrl: result.url,
  };
}

/**
 * High-level helper: Upload progress photo to private progress-photos bucket
 * Uses standard path: <userId>/progress/<photoType>_<timestamp>.jpg
 */
export async function uploadProgressPhoto(
  userId: string,
  localUri: string,
  photoType: 'front' | 'side' | 'back' = 'front'
): Promise<{ path: string; signedUrl: string } | null> {
  const ext = localUri.split('.').pop()?.toLowerCase() || 'jpg';
  const cleanExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  const path = `${userId}/progress/${photoType}_${Date.now()}.${cleanExt}`;

  const result = await uploadFile('progress-photos', path, localUri, {
    contentType: `image/${cleanExt === 'jpg' ? 'jpeg' : cleanExt}`,
    upsert: true,
  });

  if (result.error) {
    return null;
  }

  const signedUrl = await getSignedUrl('progress-photos', result.path, 3600);
  if (!signedUrl) return null;

  return {
    path: result.path,
    signedUrl,
  };
}
