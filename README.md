# Gymnix

Aplikasi fitness & workout tracking offline-first berbasis **Expo (SDK 58)**, **React Native**, **Expo Router**, **expo-sqlite**, dan **Supabase**.

## Fitur Utama

- **Home Dashboard:** Ringkasan volume mingguan, sesi rekomendasi, dan progres latihan.
- **Workout Hub & Active Logger:** Kalender mingguan, custom routines, katalog latihan dengan body muscle highlighter, pencatatan set/beban/reps real-time, rest timer, dan background notification.
- **AI Training Assistant:** Konsultasi program latihan dan rencana makan berbasis Gemini melalui Supabase Edge Function (`ai-chat`), lengkap dengan riwayat chat lokal & saved meal plans.
- **Nearby Gyms Finder:** Pencarian gym terdekat berbasis GPS via Supabase Edge Function (`gyms-nearby` / Geoapify).
- **Profile & Analytics:** Body vitals, personal records (SBD), lifetime stats, dan 12-week consistency heatmap.
- **Guest Mode & Offline-First:** Mendukung penggunaan tanpa login (`guest_local`) serta sinkronisasi otomatis via SQLite outbox (`sync_queue`) saat user login.

## Tech Stack

- **Mobile:** Expo SDK 58 · React Native 0.88 · React 19 · Expo Router · NativeWind
- **Local Persistence:** `expo-sqlite` (dengan migrasi `PRAGMA user_version`) · `expo-secure-store`
- **Backend & Auth:** Supabase (PostgreSQL + RLS, Auth + Google OAuth, Storage, Edge Functions)
- **Testing & Quality:** Jest + React Native Testing Library · ESLint · TypeScript · Maestro E2E (`flows/`)

## Menjalankan Proyek

1. Install dependencies:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env` dan isi `EXPO_PUBLIC_SUPABASE_URL` serta `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. Jalankan dev server:
   ```bash
   npx expo start
   ```

## Scripts

```bash
npm run lint        # ESLint (expo lint)
npm run typecheck   # TypeScript check (tsc --noEmit)
npm test            # Jest unit & component tests
```

## Supabase (Migrasi & Edge Functions)

- Migrasi & RLS policy: `supabase/migrations/` (`npx supabase db push --remote`)
- Edge Functions:
  - `supabase/functions/ai-chat` (memerlukan secret `GEMINI_API_KEY`)
  - `supabase/functions/gyms-nearby` (memerlukan secret `GEOAPIFY_API_KEY`)
