import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import { Vibration } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from '@/utils/haptics';
import { generateUuidV4 } from '@/utils/uuid';
import { NextExerciseItem, SetRecord } from '../types/workout.types';
import { workoutService } from '../services/workoutService';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import { settingsService } from '@/features/settings/services/settingsService';
import {
  cancelRestTimerNotification,
  dismissActiveWorkoutNotification,
  ensureWorkoutNotificationPermissions,
  scheduleRestTimerNotification,
  showRestTimerFinishedNotification,
} from '../utils/workoutNotifications';

export function useActiveWorkout() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    resume?: string;
    sessionId?: string;
    title?: string;
    exercises?: string;
    exerciseName?: string;
    exerciseIds?: string;
    muscle?: string;
    equipment?: string;
  }>();

  // Guard to prevent spawning a new session after discard/finish
  const isTerminatedRef = useRef(false);

  // Check if there is an existing session to resume (explicit resume flag or no new params)
  const isResume = params.resume === 'true';
  const isNewSession = !isResume && Boolean(params.exercises || params.title || params.exerciseName);

  // Active workout session ID & elapsed timer
  const [sessionId, setSessionId] = useState<string>(() => {
    if (params.sessionId) return params.sessionId;
    if (isNewSession) return '';
    return workoutService.getActiveSession()?.id || '';
  });

  // Timer states — synced with workoutService shared timer & pause state
  const [isTimerStarted, setIsTimerStarted] = useState<boolean>(() => {
    if (isNewSession) return true;
    const existing = workoutService.getActiveSession();
    return Boolean(existing) || isResume;
  });
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => {
    if (isNewSession) return 0;
    return workoutService.getActiveSessionElapsedSeconds();
  });
  const [isSessionPaused, setIsSessionPaused] = useState<boolean>(() => {
    if (isNewSession) return false;
    return workoutService.isSessionPaused();
  });

  // Per-exercise rest timer state (default: null = OFF for every exercise)
  const [exerciseRestDurations, setExerciseRestDurations] = useState<
    Record<string, number | null>
  >({});
  const [exerciseRestRemaining, setExerciseRestRemaining] = useState<
    Record<string, number>
  >({});
  const [activeRestExerciseKey, setActiveRestExerciseKey] = useState<
    string | null
  >(null);
  const [restFinishedNotification, setRestFinishedNotification] = useState<{
    exerciseName: string;
    id: number;
  } | null>(null);
  const restRemainingRef = useRef<Record<string, number>>({});

  const updateRestRemaining = useCallback(
    (updater: (prev: Record<string, number>) => Record<string, number>) => {
      const next = updater(restRemainingRef.current);
      restRemainingRef.current = next;
      setExerciseRestRemaining(next);
    },
    []
  );
  const hapticCuesRef = useRef<boolean>(
    settingsService.getCachedSettingsSync()?.hapticCues ?? true
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      settingsService.getSettings().then((s) => {
        if (active) {
          hapticCuesRef.current = s.hapticCues;
        }
      });
      return () => {
        active = false;
      };
    }, [])
  );

  // Default initial sets generator (1 set initially per exercise)
  const createDefaultSets = (): SetRecord[] => [
    { setNumber: 1, prev: '-', weight: '', reps: '', completed: false },
  ];

  // Per-exercise sets state - keyed by exercise name or 'primary' (restores saved sets synchronously)
  const [exerciseSets, setExerciseSets] = useState<Record<string, SetRecord[]>>(() => {
    const active = workoutService.getActiveSession();
    if (active?.id) {
      const saved = workoutService.getSessionSets(active.id);
      if (saved.length > 0) {
        const firstActiveExercise = workoutService.getActiveSessionExercises()[0];
        const map: Record<string, SetRecord[]> = {};
        for (const s of saved) {
          const parts = s.logId.split('_log_');
          const rawKey = parts[1] || 'primary';
          const exKey =
            firstActiveExercise && rawKey === firstActiveExercise
              ? 'primary'
              : rawKey;
          if (!map[exKey]) map[exKey] = [];
          map[exKey].push({
            setNumber: s.setNumber,
            prev: '-',
            weight: s.weightKg > 0 ? String(s.weightKg) : '',
            reps: s.reps > 0 ? String(s.reps) : '',
            completed: s.completed,
          });
        }
        if (!map.primary) map.primary = createDefaultSets();
        return map;
      }
    }
    return {
      primary: createDefaultSets(),
    };
  });

  // Getter for an exercise's set list
  const getExerciseSets = (key: string = 'primary'): SetRecord[] => {
    return exerciseSets[key] || createDefaultSets();
  };

  const sets = getExerciseSets('primary');

  // Database-driven exercises fallback (read synchronously from SQLite so frame 0 has data)
  const [dbExercises, setDbExercises] = useState<any[]>(() => {
    return exerciseService.getCachedSync();
  });

  // Accordion state for next exercises
  const [expandedNext, setExpandedNext] = useState<number | null>(null);

  // Resolve list of exercise names
  const parsedExercises: string[] = useMemo(() => {
    if (params.exercises) {
      try {
        const arr = JSON.parse(params.exercises);
        if (Array.isArray(arr) && arr.length > 0) return arr;
      } catch {
        // fallback
      }
    }
    if (params.exerciseName) {
      return [params.exerciseName];
    }
    const saved = workoutService.getActiveSessionExercises();
    if (saved.length > 0) return saved;
    return [];
  }, [params.exercises, params.exerciseName]);

  // Workout title
  const workoutTitle = useMemo(() => {
    if (params.title) return params.title;
    if (parsedExercises.length > 0) {
      return parsedExercises.length === 1 ? parsedExercises[0] : 'Custom Workout';
    }
    const existing = workoutService.getActiveSession();
    if (existing?.title) return existing.title;
    return 'Workout Session';
  }, [params.title, parsedExercises]);

  // Current primary exercise name
  const currentExerciseName = useMemo(() => {
    if (parsedExercises.length > 0) return parsedExercises[0];
    if (dbExercises.length > 0) return dbExercises[0].name;
    return 'Full Body Movement';
  }, [parsedExercises, dbExercises]);

  // Target description for current exercise
  const exerciseTarget = useMemo(() => {
    if (params.muscle) {
      return `Target: ${params.muscle} • ${params.equipment || 'Equipment'}`;
    }
    return 'Target: 3 Sets • Log Weight & Reps';
  }, [params.muscle, params.equipment]);

  // Initialize or resume session once on mount
  useEffect(() => {
    let isMounted = true;

    if (!sessionId && !isTerminatedRef.current) {
      ensureWorkoutNotificationPermissions().catch(() => {});
      workoutService.startSession(workoutTitle, parsedExercises).then((id) => {
        if (isMounted && !isTerminatedRef.current) {
          setSessionId(id);
          setIsTimerStarted(true);
        }
      });
    } else if (parsedExercises.length > 0) {
      workoutService.setActiveSessionExercises(parsedExercises);
    }

    if (parsedExercises.length === 0 && dbExercises.length === 0) {
      exerciseService.getAll().then((list) => {
        if (isMounted && list.length > 0) {
          setDbExercises(list);
        }
      });
    }

    return () => {
      isMounted = false;
    };
  }, []);

  // Compute next exercises dynamically
  const nextExercises: NextExerciseItem[] = useMemo(() => {
    if (parsedExercises.length > 1) {
      return parsedExercises.slice(1).map((name, idx) => ({
        id: idx + 2,
        name,
        target: 'Secondary Exercise',
        setsCount: '3 Sets • 8-12 Reps',
        note: 'Maintain solid form with controlled eccentric movement.',
      }));
    }
    if (parsedExercises.length === 0 && dbExercises.length > 1) {
      return dbExercises.slice(1, 4).map((ex, idx) => ({
        id: idx + 2,
        name: ex.name,
        target: Array.isArray(ex.primary_muscles) ? ex.primary_muscles.join(', ') : ex.target || 'Full Body',
        setsCount: '3 Sets • 8-12 Reps',
        note: Array.isArray(ex.instructions) && ex.instructions.length > 0
          ? ex.instructions[0]
          : 'Maintain solid form with controlled eccentric movement.',
      }));
    }
    return [];
  }, [parsedExercises, dbExercises]);

  // Elapsed timer ticker - synced with workoutService so pause/resume works across screens
  useEffect(() => {
    if (!isTimerStarted || isSessionPaused) return;
    const interval = setInterval(() => {
      setElapsedSeconds(workoutService.getActiveSessionElapsedSeconds());
    }, 1000);
    return () => clearInterval(interval);
  }, [isTimerStarted, isSessionPaused]);

  // Per-exercise rest countdown ticker
  const hasActiveRestCountdown = Object.values(exerciseRestRemaining).some(
    (sec) => sec > 0
  );

  useEffect(() => {
    if (!hasActiveRestCountdown) return;
    const interval = setInterval(() => {
      const prev = restRemainingRef.current;
      let changed = false;
      const next: Record<string, number> = {};
      const finishedKeys: string[] = [];

      for (const [key, sec] of Object.entries(prev)) {
        if (sec > 1) {
          next[key] = sec - 1;
          changed = true;
        } else if (sec === 1) {
          next[key] = 0;
          changed = true;
          finishedKeys.push(key);
        } else {
          next[key] = 0;
        }
      }

      if (changed) {
        restRemainingRef.current = next;
        setExerciseRestRemaining(next);
      }

      if (finishedKeys.length > 0) {
        const lastFinishedKey = finishedKeys[finishedKeys.length - 1];
        const resolvedName =
          lastFinishedKey === 'primary' ? currentExerciseName : lastFinishedKey;
        const isHapticEnabled =
          settingsService.getCachedSettingsSync()?.hapticCues ?? hapticCuesRef.current;

        if (isHapticEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Vibration.vibrate([0, 350, 150, 350]);
        }

        setRestFinishedNotification({
          exerciseName: resolvedName,
          id: Date.now(),
        });

        cancelRestTimerNotification(lastFinishedKey)
          .then(() => showRestTimerFinishedNotification(resolvedName))
          .catch(() => {});
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [hasActiveRestCountdown, currentExerciseName]);

  // Auto-hide rest completion notification banner after 4s
  useEffect(() => {
    if (!restFinishedNotification) return;
    const timer = setTimeout(() => {
      setRestFinishedNotification(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [restFinishedNotification]);

  const dismissRestNotification = () => {
    setRestFinishedNotification(null);
  };

  const toggleSetComplete = (keyOrIndex: string | number, setIndex?: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const exerciseKey = typeof keyOrIndex === 'string' ? keyOrIndex : 'primary';
    const idx = typeof keyOrIndex === 'number' ? keyOrIndex : (setIndex ?? 0);

    const currentList = exerciseSets[exerciseKey] || createDefaultSets();
    const targetItem = currentList[idx];
    if (!targetItem) return;

    const targetState = !targetItem.completed;
    const weightVal = parseFloat(targetItem.weight) || 0;
    const repsVal = parseInt(targetItem.reps, 10) || 0;

    if (targetState && (weightVal <= 0 || repsVal <= 0)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    const nextList = [...currentList];
    nextList[idx] = { ...targetItem, completed: targetState };

    setExerciseSets((prevMap) => ({
      ...prevMap,
      [exerciseKey]: nextList,
    }));

    if (sessionId) {
      const persistedKey =
        exerciseKey === 'primary' ? currentExerciseName : exerciseKey;
      workoutService.saveSet({
        setId: `${sessionId}_${persistedKey}_set_${targetItem.setNumber}`,
        logId: `${sessionId}_log_${persistedKey}`,
        setNumber: targetItem.setNumber,
        weightKg: parseFloat(targetItem.weight) || 0,
        reps: parseInt(targetItem.reps, 10) || 0,
        completed: targetState,
      });
    }

    if (targetState) {
      const configuredDuration = exerciseRestDurations[exerciseKey];
      if (configuredDuration && configuredDuration > 0) {
        updateRestRemaining((prev) => ({
          ...prev,
          [exerciseKey]: configuredDuration,
        }));
        setActiveRestExerciseKey(exerciseKey);
        const resolvedName =
          exerciseKey === 'primary' ? currentExerciseName : exerciseKey;
        scheduleRestTimerNotification(
          exerciseKey,
          resolvedName,
          configuredDuration
        ).catch(() => {});
      }
    }
  };

  const updateSetWeight = (
    keyOrIndex: string | number,
    weightOrIndex: string | number,
    maybeWeight?: string
  ) => {
    const exerciseKey = typeof keyOrIndex === 'string' ? keyOrIndex : 'primary';
    const idx = typeof keyOrIndex === 'number' ? keyOrIndex : (weightOrIndex as number);
    const weight = typeof weightOrIndex === 'string' ? weightOrIndex : (maybeWeight ?? '');

    const currentList = exerciseSets[exerciseKey] || createDefaultSets();
    const targetItem = currentList[idx];
    if (!targetItem) return;

    const weightVal = parseFloat(weight) || 0;
    const repsVal = parseInt(targetItem.reps, 10) || 0;
    const nextCompleted = weightVal > 0 && repsVal > 0 ? targetItem.completed : false;

    const nextList = [...currentList];
    nextList[idx] = { ...targetItem, weight, completed: nextCompleted };
    setExerciseSets((prevMap) => ({
      ...prevMap,
      [exerciseKey]: nextList,
    }));

    if (sessionId) {
      const persistedKey =
        exerciseKey === 'primary' ? currentExerciseName : exerciseKey;
      workoutService.saveSet({
        setId: `${sessionId}_${persistedKey}_set_${targetItem.setNumber}`,
        logId: `${sessionId}_log_${persistedKey}`,
        setNumber: targetItem.setNumber,
        weightKg: weightVal,
        reps: repsVal,
        completed: nextCompleted,
      });
    }
  };

  const updateSetReps = (
    keyOrIndex: string | number,
    repsOrIndex: string | number,
    maybeReps?: string
  ) => {
    const exerciseKey = typeof keyOrIndex === 'string' ? keyOrIndex : 'primary';
    const idx = typeof keyOrIndex === 'number' ? keyOrIndex : (repsOrIndex as number);
    const reps = typeof repsOrIndex === 'string' ? repsOrIndex : (maybeReps ?? '');

    const currentList = exerciseSets[exerciseKey] || createDefaultSets();
    const targetItem = currentList[idx];
    if (!targetItem) return;

    const weightVal = parseFloat(targetItem.weight) || 0;
    const repsVal = parseInt(reps, 10) || 0;
    const nextCompleted = weightVal > 0 && repsVal > 0 ? targetItem.completed : false;

    const nextList = [...currentList];
    nextList[idx] = { ...targetItem, reps, completed: nextCompleted };
    setExerciseSets((prevMap) => ({
      ...prevMap,
      [exerciseKey]: nextList,
    }));

    if (sessionId) {
      const persistedKey =
        exerciseKey === 'primary' ? currentExerciseName : exerciseKey;
      workoutService.saveSet({
        setId: `${sessionId}_${persistedKey}_set_${targetItem.setNumber}`,
        logId: `${sessionId}_log_${persistedKey}`,
        setNumber: targetItem.setNumber,
        weightKg: weightVal,
        reps: repsVal,
        completed: nextCompleted,
      });
    }
  };

  const addNewSet = (exerciseKey: string = 'primary') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setExerciseSets((prevMap) => {
      const currentList = prevMap[exerciseKey] || createDefaultSets();
      const lastSet = currentList[currentList.length - 1];
      const newNum = currentList.length + 1;
      const nextList = [
        ...currentList,
        {
          setNumber: newNum,
          prev: lastSet?.weight ? `${lastSet.weight} kg × ${lastSet.reps || '10'}` : '-',
          weight: lastSet ? lastSet.weight : '',
          reps: lastSet ? lastSet.reps : '',
          completed: false,
        },
      ];
      return { ...prevMap, [exerciseKey]: nextList };
    });
  };

  const removeSet = (keyOrIndex: string | number, setIndex?: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const exerciseKey = typeof keyOrIndex === 'string' ? keyOrIndex : 'primary';
    const idx = typeof keyOrIndex === 'number' ? keyOrIndex : (setIndex ?? 0);

    setExerciseSets((prevMap) => {
      const currentList = prevMap[exerciseKey] || createDefaultSets();
      const nextList = currentList
        .filter((_, i) => i !== idx)
        .map((s, i) => ({ ...s, setNumber: i + 1 }));
      return { ...prevMap, [exerciseKey]: nextList };
    });
  };

  const setExerciseRestDuration = (
    exerciseKey: string,
    durationSeconds: number | null
  ) => {
    Haptics.selectionAsync();
    const normalized =
      durationSeconds && durationSeconds > 0 ? durationSeconds : null;
    setExerciseRestDurations((prev) => ({
      ...prev,
      [exerciseKey]: normalized,
    }));
    if (!normalized) {
      updateRestRemaining((prev) => ({
        ...prev,
        [exerciseKey]: 0,
      }));
      cancelRestTimerNotification(exerciseKey).catch(() => {});
    }
  };

  const skipExerciseRest = (exerciseKey: string) => {
    Haptics.selectionAsync();
    updateRestRemaining((prev) => ({
      ...prev,
      [exerciseKey]: 0,
    }));
    setActiveRestExerciseKey((prev) => (prev === exerciseKey ? null : prev));
    cancelRestTimerNotification(exerciseKey).catch(() => {});
  };

  const adjustExerciseRest = (exerciseKey: string, deltaSeconds: number) => {
    Haptics.selectionAsync();
    const nextVal = Math.max(0, (restRemainingRef.current[exerciseKey] ?? 0) + deltaSeconds);
    if (nextVal === 0) {
      cancelRestTimerNotification(exerciseKey).catch(() => {});
    } else {
      const resolvedName =
        exerciseKey === 'primary' ? currentExerciseName : exerciseKey;
      scheduleRestTimerNotification(exerciseKey, resolvedName, nextVal).catch(() => {});
    }
    updateRestRemaining((prev) => ({
      ...prev,
      [exerciseKey]: nextVal,
    }));
  };

  const toggleSessionPause = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!isTimerStarted) {
      setIsTimerStarted(true);
      setIsSessionPaused(false);
      workoutService.setSessionPaused(false);
    } else {
      const nextPaused = !isSessionPaused;
      setIsSessionPaused(nextPaused);
      workoutService.setSessionPaused(nextPaused);
      setElapsedSeconds(workoutService.getActiveSessionElapsedSeconds());
    }
  };

    const [activeConfirmModal, setActiveConfirmModal] = useState<
      'finish' | 'discard' | 'empty_logs' | null
    >(null);

    const workoutSummary = useMemo(() => {
      const allSets = Object.values(exerciseSets).flat();
      const completedSets = allSets.filter((s) => s.completed);
      const totalVolumeKg = completedSets.reduce(
        (sum, s) => sum + (parseFloat(s.weight) || 0) * (parseInt(s.reps, 10) || 0),
        0
      );
      return {
        minutes: Math.floor(elapsedSeconds / 60),
        completedSetsCount: completedSets.length,
        totalVolumeKg,
      };
    }, [exerciseSets, elapsedSeconds]);

    const handleFinishWorkout = () => {
      if (workoutSummary.completedSetsCount === 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setActiveConfirmModal('empty_logs');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setActiveConfirmModal('finish');
    };

    const confirmFinishWorkout = async () => {
      setActiveConfirmModal(null);
      isTerminatedRef.current = true;
      const activeId =
        sessionId || workoutService.getActiveSession()?.id || generateUuidV4();
      for (const [exKey, setList] of Object.entries(exerciseSets)) {
        const persistedKey =
          exKey === 'primary' ? currentExerciseName : exKey;
        for (const s of setList) {
          const w = parseFloat(s.weight) || 0;
          const r = parseInt(s.reps, 10) || 0;
          if (s.completed || w > 0 || r > 0) {
            await workoutService.saveSet({
              setId: `${activeId}_${persistedKey}_set_${s.setNumber}`,
              logId: `${activeId}_log_${persistedKey}`,
              setNumber: s.setNumber,
              weightKg: w,
              reps: r,
              completed: s.completed,
            });
          }
        }
      }
      await workoutService.logSession({
        id: activeId,
        title: workoutTitle,
        durationSeconds: elapsedSeconds,
        totalVolumeKg: workoutSummary.totalVolumeKg,
        completedSetsCount: workoutSummary.completedSetsCount,
        finishedAt: new Date().toISOString(),
      });
      setIsTimerStarted(false);
      setIsSessionPaused(false);
      updateRestRemaining(() => ({}));
      cancelRestTimerNotification().catch(() => {});
      dismissActiveWorkoutNotification().catch(() => {});
      router.replace('/(tabs)/workout');
    };

    const handleCancelWorkout = () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setActiveConfirmModal('discard');
    };

    const confirmDiscardWorkout = async () => {
      setActiveConfirmModal(null);
      isTerminatedRef.current = true;
      await workoutService.cancelSession(sessionId);
      setIsTimerStarted(false);
      setIsSessionPaused(false);
      updateRestRemaining(() => ({}));
      cancelRestTimerNotification().catch(() => {});
      dismissActiveWorkoutNotification().catch(() => {});
      router.back();
    };

    const closeConfirmModal = () => {
      setActiveConfirmModal(null);
    };

    return {
      sessionId,
      workoutTitle,
      currentExerciseName,
      exerciseTarget,
      elapsedSeconds,
      isSessionPaused,
      isTimerStarted,
      exerciseRestDurations,
      exerciseRestRemaining,
      activeRestExerciseKey,
      restFinishedNotification,
      dismissRestNotification,
      setExerciseRestDuration,
      adjustExerciseRest,
      skipExerciseRest,
      sets,
      exerciseSets,
      getExerciseSets,
      nextExercises,
      expandedNext,
      setExpandedNext,
      toggleSetComplete,
      updateSetWeight,
      updateSetReps,
      addNewSet,
      removeSet,
      toggleSessionPause,
      handleFinishWorkout,
      handleCancelWorkout,
      activeConfirmModal,
      workoutSummary,
      confirmFinishWorkout,
      confirmDiscardWorkout,
      closeConfirmModal,
    };
  }
