import {
  computeSessionMuscleBreakdown,
  formatDurationVerbose,
  formatSessionDetailDate,
  groupSessionSets,
  mapMuscleToCategoryAndSlugs,
} from '@/features/workout/utils/workoutHistoryHelpers';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';

describe('workoutHistoryHelpers', () => {
  it('formats durations into hr/min/s', () => {
    expect(formatDurationVerbose(45)).toBe('45s');
    expect(formatDurationVerbose(125)).toBe('2min 5s');
    expect(formatDurationVerbose(3661)).toBe('1hr 1min 1s');
    expect(formatDurationVerbose(-10)).toBe('0s');
  });

  it('formats session detail dates and handles invalid inputs', () => {
    expect(formatSessionDetailDate(undefined)).toBe('');
    expect(formatSessionDetailDate('not-a-date')).toBe('');
    const formatted = formatSessionDetailDate(new Date(2026, 11, 8, 9, 5).toISOString());
    expect(formatted).toContain('Dec 8, 2026, 09:05');
  });

  it('maps muscle names to categories and body slugs', () => {
    expect(mapMuscleToCategoryAndSlugs('pectorals')).toEqual({
      category: 'Chest',
      slugs: ['chest'],
    });
    expect(mapMuscleToCategoryAndSlugs('quadriceps')).toEqual({
      category: 'Legs',
      slugs: ['quadriceps'],
    });
    expect(mapMuscleToCategoryAndSlugs('unknown')).toBeNull();
  });

  it('computes muscle breakdown percentages and body highlighter data', () => {
    const exerciseMap = new Map<string, ExerciseItem>([
      [
        'bench press',
        {
          id: '1',
          name: 'Bench Press',
          primary_muscles: ['chest'],
          secondary_muscles: ['triceps'],
        } as ExerciseItem,
      ],
    ]);

    const res = computeSessionMuscleBreakdown(
      [
        {
          exerciseName: 'Bench Press',
          sets: [
            { setNumber: 1, weightKg: 80, reps: 8, completed: true },
            { setNumber: 2, weightKg: 80, reps: 8, completed: true },
          ],
        },
      ],
      exerciseMap
    );

    expect(res.items.reduce((sum, i) => sum + i.pct, 0)).toBe(100);
    expect(res.items.some((i) => i.name === 'Full Body')).toBe(false);
    expect(res.bodyData).toEqual(
      expect.arrayContaining([
        { slug: 'chest', intensity: 2 },
        { slug: 'triceps', intensity: 1 },
      ])
    );
  });

  it('groups raw sets by exercise name and falls back to matching routine for primary', () => {
    const groups = groupSessionSets(
      [
        { logId: 's1_log_primary', setNumber: 2, weightKg: 60, reps: 10, completed: true },
        { logId: 's1_log_primary', setNumber: 1, weightKg: 50, reps: 12, completed: true },
        { logId: 's1_log_Tricep Pushdown', setNumber: 1, weightKg: 25, reps: 15, completed: true },
      ],
      'Push Day',
      [{ id: 'r1', title: 'Push Day', defaultExercises: ['Bench Press'] }]
    );

    expect(groups).toHaveLength(2);
    expect(groups[0].exerciseName).toBe('Bench Press');
    expect(groups[0].sets.map((s) => s.setNumber)).toEqual([1, 2]);
    expect(groups[1].exerciseName).toBe('Tricep Pushdown');
  });
});
