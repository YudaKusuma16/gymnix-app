import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import { profileService } from '@/features/profile/services/profileService';
import { workoutService } from '@/features/workout/services/workoutService';

let cachedExercisesMemory: ExerciseItem[] = [];
let cachedBaseContextMemory = '';
let cachedContextUserId = '';
let lastContextFetchTime = 0;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export function getCachedAssistantExercises(): ExerciseItem[] {
  return cachedExercisesMemory;
}

export function getCachedBaseContext(): string {
  return cachedBaseContextMemory;
}

export function resetAssistantContextCache(): void {
  cachedBaseContextMemory = '';
}

export async function buildDatabaseContext(userQuery: string): Promise<string> {
  const now = Date.now();
  const activeScopeId = await workoutService.syncCurrentUserScope();

  try {
    if (
      !cachedBaseContextMemory ||
      cachedContextUserId !== activeScopeId ||
      now - lastContextFetchTime > 20000
    ) {
      cachedContextUserId = activeScopeId;
      const [profile, milestones, history, plans, allExercises] =
        await Promise.all([
          withTimeout(
            profileService.getProfile(),
            2500,
            profileService as any
          ),
          withTimeout(
            profileService.getLifetimeMilestones(),
            2000,
            { totalTonnageTon: 0, totalWorkouts: 0, totalHours: 0 }
          ),
          withTimeout(workoutService.getWorkoutHistory(10), 2000, []),
          withTimeout(workoutService.getWorkoutPlans(), 2000, []),
          cachedExercisesMemory.length > 0
            ? Promise.resolve(cachedExercisesMemory)
            : withTimeout(
                exerciseService.getAll(),
                2500,
                exerciseService.getCachedSync()
              ),
        ]);

      if (Array.isArray(allExercises) && allExercises.length > 0) {
        cachedExercisesMemory = allExercises;
      }

      const sections: string[] = [];

      if (profile && profile.vitals) {
        const bmi =
          profile.vitals.heightCm > 0 && profile.vitals.weightKg > 0
            ? (
                profile.vitals.weightKg /
                Math.pow(profile.vitals.heightCm / 100, 2)
              ).toFixed(1)
            : '-';

        sections.push(
          [
            '=== ATHLETE PROFILE (FROM DATABASE) ===',
            `- Name: ${profile.fullName || 'Athlete'} (${profile.username || '@user'})`,
            `- Height: ${profile.vitals.heightCm ? `${profile.vitals.heightCm} cm` : 'Not set'}`,
            `- Weight: ${profile.vitals.weightKg ? `${profile.vitals.weightKg} kg` : 'Not set'} (BMI: ${bmi})`,
            `- Primary Goal / Objective: ${profile.trainingProgram?.primaryObjective || 'Not set'}`,
            `- Experience Level: ${profile.trainingProgram?.experienceLevel || 'Not set'}`,
            `- Training Frequency Target: ${profile.trainingProgram?.frequency || 'Not set'}`,
            `- Home Gym: ${profile.homeGym?.name || 'Not set'}`,
          ].join('\n')
        );

        const prLines: string[] = [];
        if (profile.personalRecords?.squatKg > 0) {
          prLines.push(`- Squat PR: ${profile.personalRecords.squatKg} kg`);
        }
        if (profile.personalRecords?.benchKg > 0) {
          prLines.push(`- Bench Press PR: ${profile.personalRecords.benchKg} kg`);
        }
        if (profile.personalRecords?.deadliftKg > 0) {
          prLines.push(`- Deadlift PR: ${profile.personalRecords.deadliftKg} kg`);
        }

        sections.push(
          [
            '=== PERSONAL RECORDS (FROM DATABASE) ===',
            prLines.length > 0
              ? prLines.join('\n')
              : '- No personal records logged yet.',
          ].join('\n')
        );
      }

      const activeSession = workoutService.getActiveSession();
      const historyLines: string[] = [
        `- Total Completed Workouts: ${milestones.totalWorkouts}`,
        `- Lifetime Volume Lifted: ${milestones.totalTonnageTon} tons (${milestones.totalHours} hours)`,
      ];

      if (activeSession) {
        const activeSets = workoutService.getSessionSets(activeSession.id);
        const setDesc =
          activeSets.length > 0
            ? activeSets
                .map((s) => {
                  const exName = s.logId.split('_log_')[1] || 'Exercise';
                  return `${exName} Set #${s.setNumber}: ${s.weightKg}kg x ${s.reps} (${s.completed ? 'done' : 'pending'})`;
                })
                .join('; ')
            : 'No sets logged yet';
        historyLines.push(
          `- Currently Active Session: "${activeSession.title || 'Workout'}" | Sets: ${setDesc}`
        );
      }

      if (history && history.length > 0) {
        historyLines.push('- Recent Completed Sessions:');
        for (const sess of history.slice(0, 6)) {
          const dateStr = sess.started_at
            ? new Date(sess.started_at).toISOString().split('T')[0]
            : '-';
          const durMin = Math.max(
            1,
            Math.round((Number(sess.duration_seconds) || 0) / 60)
          );
          const volKg = Number(sess.total_volume_kg) || 0;
          historyLines.push(
            `  • [${dateStr}] "${sess.title || 'Workout'}" — ${durMin} min, Volume: ${volKg} kg${sess.notes ? ` (${sess.notes})` : ''}`
          );
        }
      } else {
        historyLines.push('- No completed workout sessions recorded yet.');
      }

      if (plans && plans.length > 0) {
        historyLines.push(
          `- Saved Workout Plans: ${plans.map((p: any) => p.name).join(', ')}`
        );
      }

      sections.push(
        ['=== WORKOUT HISTORY & STATS (FROM DATABASE) ===', ...historyLines].join(
          '\n'
        )
      );

      cachedBaseContextMemory = sections.join('\n\n');
      lastContextFetchTime = now;
    }

    const exercises =
      cachedExercisesMemory.length > 0
        ? cachedExercisesMemory
        : exerciseService.getCachedSync();

    let catalogSection = '';
    if (exercises.length > 0) {
      const muscleAliasMap: Record<string, string[]> = {
        perut: ['abdominals', 'abs', 'core'],
        abs: ['abdominals', 'core'],
        core: ['abdominals', 'lower back'],
        punggung: ['lats', 'middle back', 'lower back', 'traps', 'back'],
        back: ['lats', 'middle back', 'lower back', 'traps'],
        dada: ['chest', 'pectorals'],
        chest: ['chest'],
        bahu: ['shoulders', 'delts', 'neck'],
        shoulder: ['shoulders'],
        kaki: ['quadriceps', 'hamstrings', 'calves', 'glutes', 'abductors', 'adductors'],
        leg: ['quadriceps', 'hamstrings', 'calves', 'glutes'],
        lengan: ['biceps', 'triceps', 'forearms'],
        tangan: ['biceps', 'triceps', 'forearms'],
        bicep: ['biceps'],
        tricep: ['triceps'],
        bokong: ['glutes'],
        betis: ['calves'],
      };

      const qLower = userQuery.toLowerCase();
      const targetSearchTerms = new Set<string>();
      for (const [key, mapped] of Object.entries(muscleAliasMap)) {
        if (qLower.includes(key)) {
          mapped.forEach((m) => targetSearchTerms.add(m));
        }
      }

      qLower
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
        .forEach((w) => targetSearchTerms.add(w));

      const termsArr = Array.from(targetSearchTerms);
      const matched =
        termsArr.length > 0
          ? exercises.filter((ex) => {
              const hay = `${ex.name} ${ex.category || ''} ${ex.equipment || ''} ${(ex.primary_muscles || []).join(' ')}`.toLowerCase();
              return termsArr.some((t) => hay.includes(t));
            })
          : [];

      const byMuscle = new Map<string, string[]>();
      for (const ex of exercises) {
        const m = ex.primary_muscles?.[0] || ex.category || 'general';
        const list = byMuscle.get(m) || [];
        if (list.length < 5) {
          list.push(`${ex.name} (${ex.equipment || 'bodyweight'})`);
          byMuscle.set(m, list);
        }
      }

      const catalogLines: string[] = [
        `=== GYMNIX EXERCISE DATABASE CATALOG (Total: ${exercises.length} exercises) ===`,
      ];

      if (matched.length > 0) {
        catalogLines.push(
          'Matching Exercises in Database for this request:',
          ...matched.slice(0, 20).map(
            (ex) =>
              `  • ${ex.name} [Equipment: ${ex.equipment || 'bodyweight'} | Target Muscles: ${(ex.primary_muscles || []).join(', ') || ex.category || '-'}]`
          )
        );
      }

      catalogLines.push('Sample Exercises by Muscle Group in Database:');
      for (const [muscle, items] of byMuscle.entries()) {
        catalogLines.push(`  • ${muscle}: ${items.join(', ')}`);
      }

      catalogSection = catalogLines.join('\n');
    }

    return [cachedBaseContextMemory, catalogSection].filter(Boolean).join('\n\n');
  } catch {
    return cachedBaseContextMemory || '';
  }
}
