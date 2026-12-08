import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import {
  CustomSplitItem,
  LocalWorkoutSessionRow,
  workoutService,
} from '@/features/workout/services/workoutService';
import type { SessionLogGroup } from '@/features/workout/utils/workoutHistoryHelpers';

export function useWorkoutTabData(onHistoryLoaded?: (history: any[]) => void) {
  const [activeSession, setActiveSession] = useState<LocalWorkoutSessionRow | null>(() =>
    workoutService.getActiveSession()
  );
  const [recentSessions, setRecentSessions] = useState<any[]>([]);
  const [allExercises, setAllExercises] = useState<ExerciseItem[]>(() =>
    exerciseService.getCachedSync()
  );
  const exercisesLoadedRef = useRef(allExercises.length > 0);
  const [customRoutines, setCustomRoutines] = useState<CustomSplitItem[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  useEffect(() => {
    return workoutService.subscribeActiveSession((session) => {
      setActiveSession(session);
    });
  }, []);

  const loadWorkoutData = useCallback(async () => {
    try {
      await workoutService.syncCurrentUserScope();
      setActiveSession(workoutService.getActiveSession());

      const [history, savedSplits, exercises] = await Promise.all([
        workoutService.getWorkoutHistory(100),
        workoutService.getCustomSplits(),
        exercisesLoadedRef.current ? Promise.resolve(null) : exerciseService.getAll(),
      ]);

      const safeHistory = history || [];
      setRecentSessions(safeHistory);
      onHistoryLoaded?.(safeHistory);

      if (exercises && exercises.length > 0) {
        exercisesLoadedRef.current = true;
        setAllExercises(exercises);
      }
      setCustomRoutines(savedSplits || []);
    } catch {
      // ignore offline error
    } finally {
      setIsInitialLoading(false);
    }
  }, [onHistoryLoaded]);

  useFocusEffect(
    useCallback(() => {
      loadWorkoutData();
    }, [loadWorkoutData])
  );

  const exerciseImageMap = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const ex of allExercises) {
      map[ex.name.toLowerCase()] = ex.images?.[0] ?? ex.gif_url ?? null;
    }
    return map;
  }, [allExercises]);

  const exerciseByNameMap = useMemo(() => {
    const map = new Map<string, ExerciseItem>();
    for (const ex of allExercises) {
      map.set(ex.name.toLowerCase(), ex);
    }
    return map;
  }, [allExercises]);

  const updateHistorySession = useCallback(
    async (id: string, title: string, groups: SessionLogGroup[]) => {
      const { totalVolumeKg, completedSetsCount } = await workoutService.updateWorkoutSession({
        id,
        title,
        groups,
      });

      const updatedTitle = title.trim() || 'Workout Session';
      setRecentSessions((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                title: updatedTitle,
                total_volume_kg: totalVolumeKg,
                completed_sets_count: completedSetsCount,
              }
            : item
        )
      );

      return { updatedTitle, totalVolumeKg, completedSetsCount };
    },
    []
  );

  const deleteHistorySession = useCallback(
    async (id: string) => {
      await workoutService.deleteWorkoutSession(id);
      setRecentSessions((prev) => {
        const next = prev.filter((item) => item.id !== id);
        onHistoryLoaded?.(next);
        return next;
      });
    },
    [onHistoryLoaded]
  );

  const deleteRoutine = useCallback(async (id: string) => {
    await workoutService.deleteCustomSplit(id);
    setCustomRoutines((prev) => prev.filter((r) => r.id !== id));
  }, []);

  return {
    activeSession,
    recentSessions,
    customRoutines,
    isInitialLoading,
    exerciseImageMap,
    exerciseByNameMap,
    updateHistorySession,
    deleteHistorySession,
    deleteRoutine,
  };
}
