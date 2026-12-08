-- Idempotent RLS & Storage Policy Migration for Gymnix
-- Covers all 13 public tables + 3 storage buckets (avatars, progress-photos, user-attachments)

-- 1. profiles (PK id = auth.uid())
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. user_settings (user_id = auth.uid())
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_settings_all_own" ON public.user_settings;
CREATE POLICY "user_settings_all_own" ON public.user_settings
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. exercises (public catalog read-only for anon & authenticated)
ALTER TABLE public.exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exercises_select_public" ON public.exercises;
CREATE POLICY "exercises_select_public" ON public.exercises
  FOR SELECT TO anon, authenticated
  USING (true);

-- 4. exercise_favorites
ALTER TABLE public.exercise_favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exercise_favorites_all_own" ON public.exercise_favorites;
CREATE POLICY "exercise_favorites_all_own" ON public.exercise_favorites
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. workout_plans
ALTER TABLE public.workout_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workout_plans_all_own" ON public.workout_plans;
CREATE POLICY "workout_plans_all_own" ON public.workout_plans
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. workout_plan_items (scoped via parent workout_plans.user_id)
ALTER TABLE public.workout_plan_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workout_plan_items_all_own" ON public.workout_plan_items;
CREATE POLICY "workout_plan_items_all_own" ON public.workout_plan_items
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workout_plans p
      WHERE p.id = workout_plan_items.plan_id
        AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workout_plans p
      WHERE p.id = workout_plan_items.plan_id
        AND p.user_id = auth.uid()
    )
  );

-- 7. workout_sessions
ALTER TABLE public.workout_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workout_sessions_all_own" ON public.workout_sessions;
CREATE POLICY "workout_sessions_all_own" ON public.workout_sessions
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 8. workout_logs (scoped via parent workout_sessions.user_id)
ALTER TABLE public.workout_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workout_logs_all_own" ON public.workout_logs;
CREATE POLICY "workout_logs_all_own" ON public.workout_logs
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workout_sessions s
      WHERE s.id = workout_logs.session_id
        AND s.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workout_sessions s
      WHERE s.id = workout_logs.session_id
        AND s.user_id = auth.uid()
    )
  );

-- 9. workout_sets (scoped via workout_logs -> workout_sessions.user_id)
ALTER TABLE public.workout_sets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workout_sets_all_own" ON public.workout_sets;
CREATE POLICY "workout_sets_all_own" ON public.workout_sets
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_logs l
      JOIN public.workout_sessions s ON s.id = l.session_id
      WHERE l.id = workout_sets.workout_log_id
        AND s.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_logs l
      JOIN public.workout_sessions s ON s.id = l.session_id
      WHERE l.id = workout_sets.workout_log_id
        AND s.user_id = auth.uid()
    )
  );

-- 10. body_measurements
ALTER TABLE public.body_measurements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "body_measurements_all_own" ON public.body_measurements;
CREATE POLICY "body_measurements_all_own" ON public.body_measurements
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 11. progress_photos
ALTER TABLE public.progress_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "progress_photos_all_own" ON public.progress_photos;
CREATE POLICY "progress_photos_all_own" ON public.progress_photos
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 12. personal_records
ALTER TABLE public.personal_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "personal_records_all_own" ON public.personal_records;
CREATE POLICY "personal_records_all_own" ON public.personal_records
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Storage bucket policies: avatars (public read, owner write) & private buckets
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars_owner_write" ON storage.objects;
CREATE POLICY "avatars_owner_write" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "private_buckets_owner_all" ON storage.objects;
CREATE POLICY "private_buckets_owner_all" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id IN ('progress-photos', 'user-attachments')
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id IN ('progress-photos', 'user-attachments')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
