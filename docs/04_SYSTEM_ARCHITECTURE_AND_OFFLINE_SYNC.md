# System Architecture & Offline-First Sync Specification: Gymnix

Dokumen ini menjelaskan arsitektur teknis end-to-end aplikasi **Gymnix** sesuai implementasi aktual pada codebase (**Expo SDK 58 + expo-sqlite + Supabase**).

---

## 1. Arsitektur Sistem Menyeluruh

```mermaid
flowchart TB
    subgraph Client["1. Mobile Client (Expo SDK 58 / React Native)"]
        Router["Expo Router (src/app/)"]
        Features["Feature Modules (src/features/*)"]
        SQLite[("expo-sqlite (gymnix.db + PRAGMA user_version)")]
        SyncQueue["Outbox Sync Queue (src/lib/sync/syncQueue.ts)"]
        SecureStore["expo-secure-store (Session & Routines)"]

        Router --> Features
        Features --> SQLite
        Features --> SecureStore
        Features --> SyncQueue
    end

    subgraph Supabase["2. Supabase Platform"]
        Auth["Supabase Auth (Email + Google OAuth)"]
        PostgREST["PostgreSQL + Row Level Security (12 Tables)"]
        Storage["Supabase Storage (avatars, progress-photos, user-attachments)"]
        EdgeFn["Edge Functions (ai-chat, gyms-nearby)"]
    end

    subgraph External["3. External APIs (Server-side Secrets)"]
        Gemini["Google Gemini API"]
        Places["Geoapify Places & Place Details API"]
    end

    Features --> Auth
    Features --> Storage
    SyncQueue -->|"Upsert via Deterministic UUID"| PostgREST
    Features -->|"supabase.functions.invoke"| EdgeFn
    EdgeFn --> Gemini
    EdgeFn --> Places
```

---

## 2. Struktur Kode Client (`src/`)

- **`src/app/`**: File-based routing (Expo Router). Route dijaga tetap tipis dan mendelegasikan tampilan ke `src/features/*/screens/`.
- **`src/features/`**: Modul per domain (`auth`, `exercises`, `workout`, `profile`, `settings`, `gyms`, `home`, `assistant`).
- **`src/lib/`**: Infrastruktur bersama:
  - `supabase.ts`: Klien Supabase dengan adapter `expo-secure-store` (native) / `localStorage` (web).
  - `sqlite.ts` (+ `sqlite.web.ts`): Inisialisasi database lokal dan migrasi inkremental berbasis `PRAGMA user_version`.
  - `sync/syncQueue.ts`: Outbox queue lintas-feature untuk sinkronisasi offline-first ke Supabase.
  - `storage.ts`: Helper upload & signed/public URL untuk Supabase Storage.

---

## 3. Strategi Offline-First & Outbox Sync Engine

### 3.1 Mengapa Local-First
Area gym sering memiliki sinyal seluler lemah atau terputus. Pencatatan set latihan tidak boleh menunggu respons jaringan.

### 3.2 Mekanisme Utama
1. **Deterministic & Client UUIDs (`src/utils/uuid.ts`):**
   - Sesi lokal menggunakan `generateUuidV4()` saat dimulai.
   - Saat dikirim ke Supabase, ID lokal dinormalisasi dengan `toDeterministicUuid()` sehingga operasi `upsert` bersifat idempotent tanpa risiko duplikasi.
2. **SQLite sebagai Source of Truth Lokal (`src/lib/sqlite.ts`):**
   - Sesi (`local_workout_sessions`), log latihan (`local_workout_logs`), set (`local_workout_sets`), cache latihan, cache profil, dan riwayat AI chat tersimpan langsung di SQLite.
   - Perubahan skema dikelola via array `MIGRATIONS` menggunakan `PRAGMA user_version`.
3. **Outbox Queue (`src/lib/sync/syncQueue.ts`):**
   - Mutasi (`session`, `log`, `set`, `profile`, `settings`) dimasukkan ke tabel `sync_queue` dengan status `pending`.
   - `processQueue()` mengirim batch ke Supabase jika ada sesi terautentikasi (melewati entri `guest_local`), mencatat `retry_count` hingga maksimal 5 kali, dan membersihkan entri `synced` yang lebih dari 7 hari (`purgeOldSynced`).

---

## 4. Keamanan & Edge Functions

- **Row Level Security (`supabase/migrations/`):** Seluruh tabel data pengguna hanya dapat diakses oleh pemiliknya (`auth.uid() = user_id`), sedangkan katalog `exercises` bersifat read-only untuk publik (`anon` & `authenticated`).
- **API Keys Server-Side:** `GEMINI_API_KEY` dan `GEOAPIFY_API_KEY` disimpan sebagai Supabase Secrets dan hanya diakses dari Edge Functions (`ai-chat`, `gyms-nearby`), tidak pernah di-bundle ke aplikasi client.
