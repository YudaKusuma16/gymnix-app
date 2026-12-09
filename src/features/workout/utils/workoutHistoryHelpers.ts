import type { ExtendedBodyPart, Slug } from 'react-native-body-highlighter';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import type { CustomSplitItem } from '@/features/workout/services/workoutService';

export interface SessionLogSet {
  setNumber: number;
  weightKg: number;
  reps: number;
  completed: boolean;
}

export interface SessionLogGroup {
  exerciseName: string;
  sets: SessionLogSet[];
}

export interface EditableLogGroup {
  exerciseName: string;
  sets: { setNumber: number; weightKg: string; reps: string; completed: boolean }[];
}

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const FULL_DAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

const MUSCLE_CATEGORY_RULES: { match: string[]; category: string; slugs: Slug[] }[] = [
  { match: ['chest', 'pector'], category: 'Chest', slugs: ['chest'] },
  { match: ['lat'], category: 'Back', slugs: ['upper-back'] },
  { match: ['lower back'], category: 'Back', slugs: ['lower-back'] },
  { match: ['trap'], category: 'Back', slugs: ['trapezius'] },
  { match: ['back'], category: 'Back', slugs: ['upper-back', 'lower-back'] },
  { match: ['bicep'], category: 'Arms', slugs: ['biceps'] },
  { match: ['tricep'], category: 'Arms', slugs: ['triceps'] },
  { match: ['forearm'], category: 'Arms', slugs: ['forearm'] },
  { match: ['arm'], category: 'Arms', slugs: ['biceps', 'triceps'] },
  { match: ['shoulder', 'delt'], category: 'Shoulders', slugs: ['deltoids'] },
  { match: ['quad'], category: 'Legs', slugs: ['quadriceps'] },
  { match: ['hamstring'], category: 'Legs', slugs: ['hamstring'] },
  { match: ['glute'], category: 'Legs', slugs: ['gluteal'] },
  { match: ['calv', 'calf'], category: 'Legs', slugs: ['calves'] },
  { match: ['adductor', 'abductor'], category: 'Legs', slugs: ['adductors'] },
  { match: ['leg', 'thigh'], category: 'Legs', slugs: ['quadriceps', 'hamstring'] },
  { match: ['oblique'], category: 'Core', slugs: ['obliques'] },
  { match: ['ab', 'core'], category: 'Core', slugs: ['abs'] },
  { match: ['neck'], category: 'Shoulders', slugs: ['neck'] },
];

export function formatSessionDetailDate(input?: string): string {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${FULL_DAYS[d.getDay()]}, ${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${hours}:${mins}`;
}

export function formatDurationVerbose(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const parts: string[] = [];
  if (hrs > 0) parts.push(`${hrs}hr`);
  if (mins > 0 || hrs > 0) parts.push(`${mins}min`);
  parts.push(`${secs}s`);
  return parts.join(' ');
}

export function mapMuscleToCategoryAndSlugs(rawMuscle: string): {
  category: string;
  slugs: Slug[];
} | null {
  const m = rawMuscle.trim().toLowerCase();
  if (!m) return null;
  const rule = MUSCLE_CATEGORY_RULES.find((r) => r.match.some((kw) => m.includes(kw)));
  return rule ? { category: rule.category, slugs: rule.slugs } : null;
}

export function computeSessionMuscleBreakdown(
  groups: SessionLogGroup[],
  exerciseByNameMap: Map<string, ExerciseItem>
): {
  items: { name: string; pct: number }[];
  bodyData: ExtendedBodyPart[];
} {
  if (groups.length === 0) return { items: [], bodyData: [] };

  const categoryScores = new Map<string, number>();
  const slugIntensity = new Map<Slug, number>();

  for (const group of groups) {
    const ex = exerciseByNameMap.get(group.exerciseName.toLowerCase());
    if (!ex) continue;

    const completedCount = group.sets.filter((s) => s.completed).length;
    const setWeight = completedCount > 0 ? completedCount : Math.max(1, group.sets.length);

    const primaryList = Array.isArray(ex.primary_muscles) ? ex.primary_muscles : [];
    const secondaryList = Array.isArray(ex.secondary_muscles) ? ex.secondary_muscles : [];

    for (const raw of primaryList) {
      const mapped = mapMuscleToCategoryAndSlugs(raw);
      if (!mapped) continue;
      categoryScores.set(mapped.category, (categoryScores.get(mapped.category) ?? 0) + setWeight);
      for (const slug of mapped.slugs) slugIntensity.set(slug, 2);
    }

    for (const raw of secondaryList) {
      const mapped = mapMuscleToCategoryAndSlugs(raw);
      if (!mapped) continue;
      categoryScores.set(
        mapped.category,
        (categoryScores.get(mapped.category) ?? 0) + setWeight * 0.5
      );
      for (const slug of mapped.slugs) {
        if (!slugIntensity.has(slug)) slugIntensity.set(slug, 1);
      }
    }
  }

  const entries = Array.from(categoryScores.entries()).sort((a, b) => b[1] - a[1]);
  const totalScore = entries.reduce((sum, [, val]) => sum + val, 0);
  if (totalScore <= 0) return { items: [], bodyData: [] };

  let runningPct = 0;
  const items = entries.map(([name, val], idx) => {
    if (idx === entries.length - 1) {
      return { name, pct: Math.max(0, 100 - runningPct) };
    }
    const pct = Math.round((val / totalScore) * 100);
    runningPct += pct;
    return { name, pct };
  });

  const bodyData: ExtendedBodyPart[] = Array.from(slugIntensity.entries()).map(
    ([slug, intensity]) => ({ slug, intensity })
  );

  return { items, bodyData };
}

export function groupSessionSets(
  rawSets: { logId: string; setNumber: number; weightKg: number | null; reps: number | null; completed: boolean }[],
  sessionTitle: string | null | undefined,
  customRoutines: CustomSplitItem[]
): SessionLogGroup[] {
  const normalizedTitle = String(sessionTitle || '').trim().toLowerCase();
  const matchingRoutine = customRoutines.find(
    (r) => r.title.trim().toLowerCase() === normalizedTitle
  );
  const primaryFallbackName =
    matchingRoutine?.defaultExercises?.[0] || sessionTitle || 'Exercise 1';

  const groupedMap = new Map<string, SessionLogSet[]>();

  for (const s of rawSets) {
    const parts = String(s.logId || '').split('_log_');
    const rawKey = parts[1] || 'primary';
    const exName = rawKey === 'primary' ? primaryFallbackName : rawKey;
    const list = groupedMap.get(exName) || [];
    list.push({
      setNumber: s.setNumber,
      weightKg: Number(s.weightKg) || 0,
      reps: Number(s.reps) || 0,
      completed: Boolean(s.completed),
    });
    groupedMap.set(exName, list);
  }

  return Array.from(groupedMap.entries()).map(([exerciseName, sets]) => ({
    exerciseName,
    sets: sets.sort((a, b) => a.setNumber - b.setNumber),
  }));
}
