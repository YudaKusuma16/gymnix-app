# Penjelasan 8 Persyaratan Minimum UAS IF670L — Proyek Gymnix

Dokumen ini memetakan dan menjelaskan secara detail implementasi **8 persyaratan minimum** pada *Soal UAS Praktikum IF670L — Cross Mobile Platform* berdasarkan keseluruhan arsitektur dan *codebase* proyek **Gymnix** (Expo SDK 58 / React Native 0.88 / Supabase / `expo-sqlite`).

---

## 1. Cloud / API & Authentication (W08)

**Persyaratan Soal:**
> Mengintegrasikan minimal satu layanan web eksternal untuk transaksi data CRUD melalui internet (REST, GraphQL, atau Firebase), dengan autentikasi pengguna (register/login). Tampilkan *state loading* dan *error*, serta lakukan *retry* pada *request* yang gagal alih-alih *crash*.

### Implementasi pada Gymnix

1. **Layanan Web Eksternal & CRUD (Supabase PostgreSQL / PostgREST & Storage)**
   - **Konfigurasi Klien:** `src/lib/supabase.ts` menginisialisasi `createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, ...)` dengan `autoRefreshToken: true` dan `persistSession: true`.
   - **Operasi CRUD Lintas Domain:**
     - **Create / Upsert & Update:** Menyimpan dan memperbarui `profiles`, `user_settings`, `workout_sessions`, `workout_logs`, `workout_sets`, `body_measurements`, `personal_records`, serta *upload* foto profil ke bucket `avatars` (`src/lib/storage.ts`, `uploadAvatar()`).
     - **Read:** Mengambil katalog latihan (`exercises`), riwayat latihan (`workout_sessions`, `workout_logs`, `workout_sets`), profil atlet, dan *nearby gyms* melalui Edge Function `gyms-nearby` (`src/features/gyms/services/gyms.service.ts`).
     - **Delete:** Menghapus sesi/file pada bucket atau membatalkan/menghapus entitas lokal dan riwayat chat.
   - **Row Level Security (RLS):** Diterapkan di `supabase/migrations/20261208000000_enable_rls_policies.sql` untuk 12 tabel publik (misalnya `profiles`, `user_settings`, `workout_sessions`, `workout_logs`, `workout_sets`, `body_measurements`, `progress_photos`, `personal_records`, `workout_plans`, `workout_plan_items`, `exercise_favorites`, serta `exercises` yang bersifat *read-only* publik) dan 3 *storage buckets* (`avatars`, `progress-photos`, `user-attachments`).

2. **Autentikasi Pengguna (Register, Login, Google OAuth, Guest Mode)**
   - **Email & Password:** `authService.signInWithEmail()` dan `authService.signUpWithEmail()` di `src/features/auth/services/authService.ts` menangani login, registrasi, dan pemanggilan `ensureProfileExists()` agar setiap user otomatis memiliki baris di `public.profiles`.
   - **Google OAuth (PKCE & Deep Linking):** `authService.signInWithGoogle()` menggunakan `expo-web-browser` (`WebBrowser.openAuthSessionAsync`) dan `expo-linking` dengan `getRedirectUrl()` yang adaptif (`exp://...` untuk Expo Go, `gymnix://auth/callback` untuk standalone APK, serta origin URL untuk web). `handleAuthCallbackUrl()` menukar *PKCE authorization code* (`exchangeCodeForSession`) maupun *implicit grant tokens* (`setSession`) dengan mekanisme deduplikasi *in-flight request*.
   - **Onboarding Check & Sign Out:** `needsOnboarding()` memeriksa kelengkapan `gender`, `fitness_goal`, dan `experience_level`, sedangkan `signOut()` membersihkan *cached profile* dan *user scope* lokal sebelum memanggil `supabase.auth.signOut()`.

3. **Penanganan State Loading, Error, dan Retry Tanpa Crash**
   - **Loading & Error State di UI:**
     - Halaman Auth (`src/app/(auth)/sign-in.tsx`, `src/features/auth/hooks/useSignIn.ts`) menampilkan `loading` / `googleLoading` (*ActivityIndicator*) dan menerjemahkan error Supabase ke pesan ramah pengguna melalui `formatAuthError()` (misalnya kredensial salah, email sudah terdaftar, atau *network request failed*).
     - Halaman Gyms (`src/app/(tabs)/gyms.tsx`, `src/features/gyms/hooks/useGymList.ts`) menampilkan *Skeleton* loading, *pull-to-refresh* (`RefreshControl`), *state error* (`errorMessage` + tombol **Retry** dengan ikon `cloud-offline-outline`) ketika GPS/izin lokasi mati atau Edge Function gagal, sehingga aplikasi tetap aman tanpa *crash*.
     - Halaman AI Assistant (`src/features/assistant/hooks/useAssistantChat.ts`) menampilkan indikator `isTyping` dan pesan fallback informatif ketika server gagal merespons.
   - **Mekanisme Retry Otomatis (Offline-First Outbox Queue):**
     - Di `src/lib/sync/syncQueue.ts`, setiap mutasi offline/online (`session`, `log`, `set`, `profile`, `settings`) dimasukkan ke tabel SQLite `sync_queue` (`enqueue()`).
     - `processQueue()` memproses antrean dalam batch (`BATCH_LIMIT = 20`) menggunakan *deterministic UUID* (`toDeterministicUuid()`) agar operasi `upsert` ke Supabase bersifat idempoten.
     - Jika request gagal (misalnya offline atau *timeout*), status item diubah menjadi `'failed'`, `retry_count` dinaikkan, pesan error dicatat di `last_error`, dan item akan dicoba ulang (*retry*) secara otomatis hingga `MAX_RETRIES = 5` tanpa membuat aplikasi *crash*. Entri `guest_local` dilewati agar tidak bocor ke database cloud.

---

## 2. Native Device Feature (W07)

**Persyaratan Soal:**
> Menggunakan minimal satu fitur perangkat (misalnya kamera, geolokasi/peta, sensor, biometrik, *push notification*, penyimpanan file), dengan penanganan izin (*permission*) yang benar.

### Implementasi pada Gymnix

Gymnix mengintegrasikan **beberapa fitur native perangkat sekaligus** dengan *runtime permission handling* yang eksplisit dan *graceful fallback*:

1. **Geolokasi & Reverse Geocoding (`expo-location`) + Deep Link Maps**
   - **Lokasi Kode:** `src/features/gyms/hooks/useGymList.ts` (`resolveCoordinates()`), `src/app/(tabs)/gyms.tsx`, dan `src/features/gyms/services/gyms.service.ts` (`radiusMeters = 25000`).
   - **Cara Kerja & Permission Handling:**
     - Memanggil `Location.requestForegroundPermissionsAsync()` secara *runtime* saat tab Gyms dibuka.
     - Jika `status === 'granted'`, mengambil posisi cepat via `Location.getLastKnownPositionAsync()` lalu *fallback* ke `Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low })`, dan melakukan `Location.reverseGeocodeAsync()` untuk mendapatkan nama kota/area (dengan *fallback* ke `locality` dari hasil `gyms-nearby`).
     - Jika izin ditolak (`status !== 'granted'`) atau GPS tidak tersedia, `resolveCoordinates()` mengembalikan `{ lat: null, lng: null }` (`'Location Off'` / `'Location Unavailable'`), mengosongkan daftar gym, dan menampilkan pesan error beserta tombol **Retry** tanpa *crash*.
     - Mengetuk kartu gym di `src/app/(tabs)/gyms.tsx` langsung membuka aplikasi peta native (`maps://` di iOS, `geo:` di Android, atau OpenStreetMap di web/fallback) melalui `Linking.openURL()`.

2. **Kamera & Galeri Foto + Image Manipulation (`expo-image-picker` & `expo-image-manipulator`)**
   - **Lokasi Kode:** `src/app/(account)/edit-profile.tsx` dan deklarasi permission di `app.json` (plugin `expo-image-picker` dengan `cameraPermission` & `photosPermission`).
   - **Cara Kerja & Permission Handling:**
     - **Galeri:** `pickFromLibrary()` memanggil `ImagePicker.requestMediaLibraryPermissionsAsync()`. Jika ditolak, menampilkan `Alert.alert('Izin Galeri Diperlukan', ...)`.
     - **Kamera:** `captureFromCamera()` memanggil `ImagePicker.requestCameraPermissionsAsync()`. Jika ditolak, menampilkan `Alert.alert('Izin Kamera Diperlukan', ...)`.
     - Foto yang dipilih/diambil langsung di-resize dan dikompresi di sisi klien menggunakan `manipulateAsync(uri, [{ resize: { width: 512 } }], { compress: 0.7, format: SaveFormat.JPEG, base64: true })` sebelum diunggah ke Supabase Storage (`avatars`).

3. **Local / Push Notifications (`expo-notifications`)**
   - **Lokasi Kode:** `src/features/workout/utils/workoutNotifications.ts`, `src/features/workout/hooks/useActiveWorkout.ts`, dan `src/app/_layout.tsx`.
   - **Cara Kerja & Permission Handling:**
     - `ensureWorkoutNotificationPermissions()` membuat dua Android Notification Channel (`'active-workout'` dan `'rest-timer'` dengan suara & getaran), lalu memeriksa `getPermissionsAsync()` dan meminta izin via `requestPermissionsAsync()`.
     - Saat aplikasi masuk ke `background`/`inactive` ketika ada sesi latihan aktif (`AppState.addEventListener('change', ...)` di `src/app/_layout.tsx`), `showActiveWorkoutNotification()` menampilkan notifikasi persisten (*sticky* di Android) berisi judul latihan, durasi berjalan, jumlah set selesai, dan jumlah latihan.
     - Saat *rest timer* aktif atau selesai di `useActiveWorkout.ts`, `scheduleRestTimerNotification()`, `cancelRestTimerNotification()`, dan `showRestTimerFinishedNotification()` menjadwalkan serta menampilkan pengingat waktu istirahat.
     - Saat notifikasi diketuk (`subscribeWorkoutNotificationTap`), pengguna langsung diarahkan kembali ke layar `/workout-active`.

4. **Penyimpanan Lokal SQLite & Haptics (`expo-sqlite` & `expo-haptics`)**
   - `src/lib/sqlite.ts` mengelola database lokal `gymnix.db` dengan migrasi skema `PRAGMA user_version` untuk penyimpanan sesi, log, set, cache latihan, cache profil, dan riwayat AI chat.
   - `src/utils/haptics.ts` memberikan umpan balik taktil (*haptic feedback*) saat memilih filter, menyelesaikan set, atau interaksi tombol penting.

---

## 3. AI/ML Feature (W10)

**Persyaratan Soal:**
> Menambahkan minimal satu fitur AI/ML: *on-device* (misalnya ML Kit, TensorFlow Lite) atau *cloud AI API* yang dipanggil melalui *backend/proxy* milik sendiri (*API key* tidak boleh disimpan di dalam aplikasi).

### Implementasi pada Gymnix

Gymnix mengimplementasikan **Gymnix Coach (AI Training & Nutrition Assistant)** berbasis **Google Gemini API** yang dipanggil secara aman melalui **Supabase Edge Function (`ai-chat`) sebagai backend/proxy**:

1. **Arsitektur Proxy & Keamanan API Key**
   - **Backend Proxy (`supabase/functions/ai-chat/index.ts`):**
     - `GEMINI_API_KEY` disimpan sebagai *Supabase Secret* (`Deno.env.get('GEMINI_API_KEY')`) di server Edge Function, sehingga **sama sekali tidak pernah disimpan atau di-bundle ke dalam aplikasi mobile**.
     - Edge Function menerapkan *timeout* per model (`AbortController` 8000 ms) serta mekanisme *model fallback* berurutan (`CANDIDATE_MODELS`: `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, `gemini-3.8-flash`) untuk keandalan tinggi.
   - **Client Service (`src/features/assistant/services/aiChatService.ts`):**
     - Aplikasi hanya memanggil `supabase.functions.invoke('ai-chat', { body: { systemPrompt, contents, temperature: 0.5 } })` tanpa mengetahui API key Gemini.

2. **Konteks Personalisasi & Kegunaan Fitur**
   - `buildDatabaseContext()` (`src/features/assistant/services/assistantContextService.ts`) menyuntikkan profil atlet (tinggi, berat, BMI, tujuan latihan), riwayat latihan, Personal Records, serta katalog latihan Gymnix ke dalam *system prompt* (dengan batas timeout `CONTEXT_TIMEOUT_MS = 3000` dan *cached fallback*).
   - `aiChatService.ts` membatasi jendela riwayat percakapan (`HISTORY_WINDOW = 8`) dan menerapkan *domain guardrails* agar asisten tetap fokus pada topik gym, kebugaran, nutrisi olahraga, dan fitur Gymnix.
   - `useAssistantChat.ts` juga melakukan *fast-path* lokal untuk sapaan kasual dan penolakan pertanyaan *off-topic* (`isOffTopicOrMathQuery`) sehingga menghemat panggilan API.
   - **Actionable AI Output (`src/features/assistant/utils/aiResponseParser.ts`):** Respons AI diparsing oleh `extractSuggestedRoutine()` dan `extractSuggestedMealPlan()` sehingga pengguna bisa langsung menyimpan rekomendasi program latihan ke Custom Routine atau menyimpan rencana makan ke daftar *Saved Meal Plans* secara lokal.

---

## 4. Performance (W09)

**Persyaratan Soal:**
> Menerapkan praktik performa dasar: *list* tervirtualisasi (`FlatList`/`FlashList`/`ListView.builder`), gambar yang di-*resize* dan di-*cache*, serta *cleanup* timer/listener. Sertakan satu *screenshot* hasil *profiling* (Flipper, React Native perf monitor, atau Flutter DevTools).

### Implementasi pada Gymnix

1. **Virtualized Lists (`FlatList` dengan Optimasi Rendering)**
   - **Katalog Latihan (`src/app/(workout)/exercise-list.tsx`):** Menggunakan `FlatList` dengan konfigurasi performa lengkap:
     - `getItemLayout={getItemLayout}` untuk menghindari kalkulasi layout dinamis per baris (`EXERCISE_ROW_HEIGHT = 76`).
     - `initialNumToRender={10}`, `maxToRenderPerBatch={6}`, `windowSize={5}`, `updateCellsBatchingPeriod={30}`, dan `removeClippedSubviews={Platform.OS === 'android'}`.
     - Komponen baris `ExerciseCard` (`src/features/exercises/components/ExerciseCard.tsx`) dibungkus `React.memo` untuk mencegah *re-render* yang tidak perlu.
   - **Kalender Mingguan (`src/features/workout/components/TrainTabContent.tsx`) & Wheel Picker (`src/components/ui/WheelPickerModal.tsx`):** Menggunakan `FlatList` tervirtualisasi (termasuk `pagingEnabled` horizontal untuk minggu latihan).

2. **Resized & Cached Images (`expo-image` + `expo-image-manipulator`)**
   - **Caching Gambar (`expo-image`):** Digunakan di `ExerciseCard.tsx`, `edit-profile.tsx`, `settings.tsx`, `home.tsx`, `ProfileHeroCard.tsx`, `SessionDetailModal.tsx`, `workout-active.tsx`, `add-routine.tsx`, dan `exercise-detail.tsx`.
     - Pada `ExerciseCard.tsx`, komponen `<Image>` dikonfigurasi dengan ukuran tetap `52x52`, `contentFit="cover"`, `autoplay={false}`, `cachePolicy="memory-disk"`, dan `recyclingKey={exercise.id}` agar gambar di-*cache* di memori/disk dan aman saat sel `FlatList` di-recycle.
   - **Resize & Kompresi Sebelum Upload:** Pada `src/app/(account)/edit-profile.tsx`, foto avatar di-resize ke lebar maksimum `512px` (`[{ resize: { width: 512 } }]`) dan dikompresi ke JPEG (`compress: 0.7`) via `expo-image-manipulator` sebelum dikirim ke Supabase Storage.

3. **Cleanup Timer & Event Listener**
   - **Timers (`clearInterval` / `clearTimeout`):**
     - `src/features/workout/hooks/useActiveWorkout.ts`: Membersihkan `setInterval` untuk durasi sesi aktif dan *rest timer* serta `setTimeout` pada fungsi *cleanup* `useEffect`.
     - `src/features/workout/components/ActiveWorkoutFloatingBar.tsx`: Membersihkan `setInterval` pada unmount.
     - `src/features/exercises/hooks/useExerciseList.ts`: Membersihkan `setTimeout` *debounce* pencarian.
     - `src/app/(workout)/exercise-detail.tsx`, `src/app/auth/callback.tsx`, `src/components/ui/WheelPickerModal.tsx`, dan `assistantHelpers.ts` (`withTimeout`): Seluruh timer dibersihkan di `return () => ...` atau blok `finally`.
   - **Event Listeners (`sub.remove()`):**
     - `src/app/_layout.tsx`: Membersihkan `Linking.addEventListener('url', ...)` (`sub.remove()`), `AppState.addEventListener('change', ...)` (`appStateSub.remove()`), dan `subscribeWorkoutNotificationTap` (`unsubscribeTap()`).
     - `src/app/(tabs)/_layout.tsx`: Membersihkan `BackHandler.addEventListener('hardwareBackPress', ...)` (`sub.remove()`) pada `useFocusEffect`.
     - `src/hooks/use-keyboard-visible.ts`: Membersihkan `showSub.remove()` dan `hideSub.remove()`.
     - `src/app/(workout)/workout-active.tsx` & `src/features/workout/utils/workoutNotifications.ts`: Membersihkan listener back/notification saat unmount.

4. **Catatan Bukti Profiling (untuk Laporan Akhir)**
   - Untuk kelengkapan dokumen pengumpulan UAS, sertakan **1 screenshot hasil profiling** (misalnya **React Native Perf Monitor** dari Dev Menu saat menjalankan build development / `Show Perf Monitor` yang menampilkan FPS UI/JS ~60fps saat *scrolling* `ExerciseList` atau `WorkoutScreen`, atau **React Native DevTools / Flipper**) pada bagian *Performance* di Laporan Akhir.

---

## 5. Security (W11)

**Persyaratan Soal:**
> Menyimpan token di *secure storage* (Keychain/Keystore, misalnya `expo-secure-store` atau `flutter_secure_storage`), bukan di `AsyncStorage`/`SharedPreferences`. Tidak ada *secret* yang di-*hardcode* di repository, hanya menggunakan HTTPS, dan *debug mode* dinonaktifkan pada *release build* (mengacu pada OWASP Mobile Top 10).

### Implementasi pada Gymnix (Mengacu OWASP Mobile Top 10)

1. **Penyimpanan Token di Secure Storage (M9: Insecure Data Storage)**
   - Pada `src/lib/supabase.ts`, klien Supabase menggunakan `ExpoSecureStoreAdapter` yang membungkus `expo-secure-store` (`SecureStore.getItemAsync`, `SecureStore.setItemAsync`, `SecureStore.deleteItemAsync`) untuk platform native (Android Keystore / iOS Keychain). Token sesi JWT (`access_token` dan `refresh_token`) **tidak pernah** disimpan di `AsyncStorage` atau `SharedPreferences` polos.
   - Plugin `"expo-secure-store"` juga terdaftar resmi di `app.json`.

2. **Tidak Ada Hardcoded Secrets di Repository (M1: Improper Credential Usage)**
   - Variabel lingkungan client (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`) dibaca melalui `process.env` di `src/lib/supabase.ts`, dan repository hanya menyertakan template `.env.example` (file `.env` diabaikan oleh `.gitignore`).
   - Kunci rahasia sensitif (`GEMINI_API_KEY` dan `GEOAPIFY_API_KEY`) disimpan **hanya di server-side Supabase Secrets** dan diakses melalui `Deno.env.get(...)` di Edge Functions (`supabase/functions/ai-chat/index.ts` dan `supabase/functions/gyms-nearby/index.ts`).

3. **Komunikasi HTTPS Only & Authorization Server-Side (M5: Insecure Communication & M3: Insecure Auth/AuthZ)**
   - Seluruh endpoint eksternal menggunakan **HTTPS**: Supabase Project URL (`https://...supabase.co`), Google Gemini API (`https://generativelanguage.googleapis.com/...`), dan Geoapify API (`https://api.geoapify.com/...`).
   - OAuth Google menggunakan alur PKCE (`exchangeCodeForSession`) dengan redirect scheme khusus aplikasi (`gymnix://auth/callback` di produksi).
   - Otorisasi database ditegakkan di sisi server melalui PostgreSQL **Row Level Security (RLS)** pada `supabase/migrations/20261208000000_enable_rls_policies.sql` sehingga user hanya dapat membaca/mengubah data milik `auth.uid()` sendiri.

4. **Hardening Release Build**
   - Profil `production` di `eas.json` membangun bundle release Android tanpa Dev Client (`developmentClient` hanya aktif di profil `development`), dan `android/app/build.gradle` mengaktifkan ProGuard (`proguard-android-optimize.txt`) pada `buildTypes.release`.
   - **Catatan Verifikasi Sebelum Build Final:** `babel.config.js` saat ini belum menyertakan plugin penghapus `console.log` di produksi (seperti `babel-plugin-transform-remove-console`), sehingga disarankan menambahkannya atau memastikan log sensitif tidak tercetak pada release APK akhir.

---

## 6. Testing (W12)

**Persyaratan Soal:**
> Menguji aplikasi dengan metode pengujian apa pun (misalnya skenario uji manual, *unit test*, *widget/component test*, *E2E test*, atau *user testing*). Tidak ada jumlah minimum test: yang penting pengujian benar-benar dilakukan dan dijelaskan di laporan (apa yang diuji, bagaimana caranya, hasilnya, serta bug yang ditemukan/diperbaiki).

### Implementasi pada Gymnix

Gymnix menerapkan strategi pengujian berlapis menggunakan **Automated Unit & Component Tests (Jest + React Native Testing Library)** serta **E2E UI Flow Tests (Maestro)**:

1. **Automated Unit & Component Tests (`jest` & `@testing-library/react-native`)**
   - Konfigurasi di `jest.config.js` (preset `jest-expo`, `coverageThreshold` global 70% untuk statements, functions, lines).
   - **Hasil Eksekusi Aktual (`npm test -- --watchAll=false`):** **13 test suites passed, 59 tests passed (0 failed)**:
     - **Auth:** `src/features/auth/services/__tests__/authService.test.ts` (email sign-in/sign-up, Google OAuth PKCE & fallback session, `formatAuthError`), `src/features/auth/hooks/__tests__/useSignIn.test.ts`.
     - **Offline Sync Queue:** `src/lib/sync/__tests__/syncQueue.test.ts` (enqueue, batch processing, skip `guest_local`, retry & error handling pada `processQueue`, `purgeOldSynced`).
     - **Workout & History:** `src/features/workout/hooks/__tests__/useWorkoutHub.test.ts`, `src/features/workout/utils/__tests__/workoutHistoryHelpers.test.ts`.
     - **Exercises:** `src/features/exercises/hooks/__tests__/useExerciseList.test.ts`, `src/features/exercises/components/__tests__/ExerciseCard.test.tsx`.
     - **AI Assistant:** `src/features/assistant/services/__tests__/aiChatService.test.ts`, `src/features/assistant/utils/__tests__/assistantHelpers.test.ts`.
     - **Gyms Service:** `src/features/gyms/services/__tests__/gyms.service.test.ts` (sukses, error HTTP Edge Function, error jaringan).
     - **Profile & Shared UI/Utils:** `src/features/profile/components/__tests__/ProfileHeroCard.test.tsx`, `src/components/ui/__tests__/ConfirmModal.test.tsx`, `src/utils/__tests__/uuid.and.formatters.test.ts`.

2. **End-to-End (E2E) Mobile Flows (Maestro)**
   - Skenario uji E2E tersimpan di direktori `flows/`:
     - `flows/01_guest_and_signin_flow.yaml` (alur masuk mode tamu & sign-in).
     - `flows/02_exercise_library_flow.yaml` (pencarian & filter katalog latihan).
     - `flows/03_workout_logger_flow.yaml` (memulai latihan, mencatat set/beban/reps, dan menyelesaikan sesi).

3. **Contoh Bug yang Ditemukan & Diperbaiki Selama Pengembangan/Pengujian**
   - **Duplikasi OAuth Callback di Android:** Listener `WebBrowser.openAuthSessionAsync` dan `Linking.addEventListener` sempat memicu pemrosesan URL callback dua kali; diperbaiki di `src/features/auth/services/authService.ts` menggunakan `inFlightAuthUrl` / `inFlightAuthPromise` untuk deduplikasi.
   - **Duplikasi Data Sync Saat Offline-to-Online:** Sesi lokal berisiko terduplikasi saat retry `upsert`; diperbaiki menggunakan `toDeterministicUuid()` di `src/lib/sync/syncQueue.ts` dan `src/utils/uuid.ts`.
   - **Crash Native Module `expo-notifications` di Environment Tertentu:** Ditangani dengan pengecekan `hasRequiredNativeNotificationModules()` dan *lazy `require`* di `src/features/workout/utils/workoutNotifications.ts`.

---

## 7. Production-Ready APK (W13)

**Persyaratan Soal:**
> Menyerahkan APK *release* yang ditandatangani dan semirip mungkin dengan aplikasi produksi: dapat diinstal dan dijalankan di perangkat Android asli tanpa *dev server* (bukan Metro/Expo Go/*debug build*), memiliki nama aplikasi, ikon, dan *splash screen* yang layak, nomor versi, tanpa *debug menu* atau *console log*, terhubung ke *backend live*, meminta izin saat *runtime*, serta menangani kondisi tanpa internet dan *error* dengan baik tanpa *crash*.

### Implementasi pada Gymnix

1. **Identitas Aplikasi, Ikon, Splash Screen, & Versi (`app.json`)**
   - **Nama & Package:** `"name": "Gymnix"`, `"slug": "Gymnix"`, `"android.package": "com.gymnix.app"`, `"scheme": "gymnix"`, serta `"extra.eas.projectId"` yang telah terhubung ke proyek EAS.
   - **Nomor Versi:** `"version": "1.0.0"` (`versionCode 1`, `versionName "1.0.0"` di `android/app/build.gradle`), dengan `autoIncrement: true` pada profil `production` di `eas.json`.
   - **Ikon & Adaptive Icon:** `./assets/images/icon.png` dan `adaptiveIcon` Android (`android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, background `#141623`).
   - **Splash Screen:** Plugin `expo-splash-screen` (`./assets/images/splash-icon.png`, background `#141623`) dikendalikan secara halus di `src/app/_layout.tsx` (`SplashScreen.preventAutoHideAsync()` hingga font `PlusJakartaSans` dan ikon selesai dimuat, lalu `SplashScreen.hideAsync()`).

2. **Konfigurasi Release Build & Signing (`eas.json` & `android/app/build.gradle`)**
   - `eas.json` menyediakan profil `preview` (`"distribution": "internal"`, `"android": { "buildType": "apk" }`) dan `production` untuk membangun **signed release APK/AAB** melalui EAS Build tanpa membutuhkan Metro dev server atau Expo Go.
   - *(Catatan penting: pada build lokal Gradle di `android/app/build.gradle`, `buildTypes.release` masih menunjuk `signingConfigs.debug` sebagai placeholder lokal—untuk pengumpulan APK release yang ditandatangani, gunakan hasil build EAS (`eas build --platform android --profile preview` / `production`) atau konfigurasi keystore release khusus).*

3. **Koneksi Backend Live, Runtime Permissions, & Offline Resilience**
   - Terhubung ke proyek Supabase live (`EXPO_PUBLIC_SUPABASE_URL` & Edge Functions `ai-chat`, `gyms-nearby`).
   - Izin kamera, galeri, lokasi, dan notifikasi diminta secara *runtime* tepat saat fitur digunakan.
   - Kondisi tanpa internet ditangani secara *offline-first* melalui `expo-sqlite` + `syncQueueService` (latihan tetap berjalan penuh offline, cache latihan & profil tetap terbaca, dan error API pada Gyms/AI/Auth ditangani dengan pesan error/fallback tanpa *crash*).

---

## 8. Case Study Reflection (W14)

**Persyaratan Soal:**
> Membandingkan pilihan *framework* dan arsitektur Anda dengan satu aplikasi *cross-platform* di dunia nyata (apa yang diadopsi, diadaptasi, atau dilakukan berbeda), pada Laporan Akhir bagian 3.4.

### Bahan Refleksi Studi Kasus untuk Laporan Akhir (Bagian 3.4)

Sebagai pembanding aplikasi *cross-platform* di dunia nyata, proyek **Gymnix** dapat dibandingkan dengan **Strong** atau **Hevy** (aplikasi *workout tracker* populer yang berjalan di iOS dan Android—dengan Hevy menggunakan ekosistem React Native/Expo untuk pengalaman *cross-platform* yang konsisten dan responsif di gym):

1. **Pemilihan Framework (React Native + Expo SDK 58 + Expo Router)**
   - **Apa yang Diadopsi:** Penggunaan React Native + Expo dengan *file-based routing* (`Expo Router`), animasi native (`react-native-reanimated`), dan *haptic feedback* (`expo-haptics`) untuk menyamai responsivitas aplikasi fitness komersial saat pengguna mencatat set dengan cepat di sela latihan.
   - **Apa yang Diadaptasi:** Pemakaian *NativeWind* (Tailwind CSS untuk React Native) dan `expo-image` dengan `memory-disk` caching agar UI gelap (*dark theme* `#000000` dengan aksen `#BE3144`) konsisten di Android dan Web/iOS tanpa menulis *stylesheet* terpisah per platform.

2. **Arsitektur Data & Offline-First (SQLite Outbox + Supabase vs Backend Kustom)**
   - **Apa yang Diadopsi:** Pola **Local-First / Offline-First** seperti pada aplikasi *workout tracker* dunia nyata (Strong/Hevy), di mana pencatatan set dan timer istirahat tidak boleh bergantung pada sinyal internet di ruang gym bawah tanah. Di Gymnix, `expo-sqlite` (`gymnix.db`) menjadi *source of truth* utama selama sesi aktif berlangsung.
   - **Apa yang Diadaptasi:** Mekanisme **Outbox Sync Queue (`sync_queue`)** dengan *deterministic UUID* (`toDeterministicUuid`) agar sinkronisasi tertunda ke cloud tetap idempoten saat koneksi kembali pulih.
   - **Apa yang Dilakukan Berbeda:**
     - Alih-alih membangun backend microservice sendiri (Node.js/Go + PostgreSQL + Redis + Auth server terpisah) seperti aplikasi skala besar, Gymnix memanfaatkan **Supabase BaaS** (PostgreSQL + RLS + Storage + Auth + Deno Edge Functions) sehingga pengembangan oleh tim kecil jauh lebih cepat namun tetap aman (API key AI/Geoapify terisolasi di Edge Functions).
     - Gymnix menambahkan fitur **Guest Mode (`guest_local`)** tanpa wajib login di awal, serta **AI Training & Meal Assistant** terintegrasi konteks profil/PR pengguna—fitur yang membedakan Gymnix dari aplikasi pencatat latihan tradisional.
