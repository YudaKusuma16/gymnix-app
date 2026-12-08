import { ActionSheetModal } from '@/components/ui/ActionSheetModal';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { GRADIENTS } from '@/constants/gradients';
import { FONTS } from '@/constants/typography';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import {
  CURRENT_WEEK_INDEX,
  toLocalDateKey,
  useWorkoutHub,
} from '@/features/workout/hooks/useWorkoutHub';
import {
  CustomSplitItem,
  LocalWorkoutSessionRow,
  workoutService,
} from '@/features/workout/services/workoutService';
import * as Haptics from '@/utils/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Body, { type ExtendedBodyPart, type Slug } from 'react-native-body-highlighter';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const FULL_DAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

function formatSessionDetailDate(input?: string): string {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${FULL_DAYS[d.getDay()]}, ${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${hours}:${mins}`;
}

function formatDurationVerbose(totalSeconds: number): string {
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

function mapMuscleToCategoryAndSlugs(rawMuscle: string): {
  category: string;
  slugs: Slug[];
} {
  const m = rawMuscle.trim().toLowerCase();
  if (m.includes('chest') || m.includes('pector')) {
    return { category: 'Chest', slugs: ['chest'] };
  }
  if (m.includes('lat')) {
    return { category: 'Back', slugs: ['upper-back'] };
  }
  if (m.includes('lower back')) {
    return { category: 'Back', slugs: ['lower-back'] };
  }
  if (m.includes('trap')) {
    return { category: 'Back', slugs: ['trapezius'] };
  }
  if (m.includes('back')) {
    return { category: 'Back', slugs: ['upper-back', 'lower-back'] };
  }
  if (m.includes('bicep')) {
    return { category: 'Arms', slugs: ['biceps'] };
  }
  if (m.includes('tricep')) {
    return { category: 'Arms', slugs: ['triceps'] };
  }
  if (m.includes('forearm')) {
    return { category: 'Arms', slugs: ['forearm'] };
  }
  if (m.includes('arm')) {
    return { category: 'Arms', slugs: ['biceps', 'triceps'] };
  }
  if (m.includes('shoulder') || m.includes('delt')) {
    return { category: 'Shoulders', slugs: ['deltoids'] };
  }
  if (m.includes('quad')) {
    return { category: 'Legs', slugs: ['quadriceps'] };
  }
  if (m.includes('hamstring')) {
    return { category: 'Legs', slugs: ['hamstring'] };
  }
  if (m.includes('glute')) {
    return { category: 'Legs', slugs: ['gluteal'] };
  }
  if (m.includes('calv') || m.includes('calf')) {
    return { category: 'Legs', slugs: ['calves'] };
  }
  if (m.includes('adductor') || m.includes('abductor')) {
    return { category: 'Legs', slugs: ['adductors'] };
  }
  if (m.includes('leg') || m.includes('thigh')) {
    return { category: 'Legs', slugs: ['quadriceps', 'hamstring'] };
  }
  if (m.includes('oblique')) {
    return { category: 'Core', slugs: ['obliques'] };
  }
  if (m.includes('ab') || m.includes('core')) {
    return { category: 'Core', slugs: ['abs'] };
  }
  if (m.includes('neck')) {
    return { category: 'Shoulders', slugs: ['neck'] };
  }
  return { category: 'Full Body', slugs: [] };
}

export default function WorkoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    weeks,
    currentWeekPage,
    selectedCalendarDay,
    selectedCalendarItem,
    selectDay,
    changeWeekPage,
    syncCalendarWithHistory,
    startNewWorkout,
    browseExerciseList,
  } = useWorkoutHub();
  const [calendarWidth, setCalendarWidth] = useState(
    () => Dimensions.get('window').width - 40
  );

  const [activeSession, setActiveSession] =
    useState<LocalWorkoutSessionRow | null>(() =>
      workoutService.getActiveSession()
    );
  const [recentSessions, setRecentSessions] = useState<any[]>([]);
  const [selectedLogSession, setSelectedLogSession] = useState<any | null>(null);
  const [selectedLogGroups, setSelectedLogGroups] = useState<
    {
      exerciseName: string;
      sets: { setNumber: number; weightKg: number; reps: number; completed: boolean }[];
    }[]
  >([]);
  const [allExercises, setAllExercises] = useState<ExerciseItem[]>(() =>
    exerciseService.getCachedSync()
  );
  const exercisesLoadedRef = useRef(allExercises.length > 0);
  const [customRoutines, setCustomRoutines] = useState<CustomSplitItem[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'train' | 'routine'>('train');
  const [menuRoutine, setMenuRoutine] = useState<CustomSplitItem | null>(null);
  const [routineToDelete, setRoutineToDelete] = useState<CustomSplitItem | null>(null);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [historyToDelete, setHistoryToDelete] = useState<any | null>(null);
  const [isEditingLog, setIsEditingLog] = useState(false);
  const [editLogTitle, setEditLogTitle] = useState('');
  const [editLogGroups, setEditLogGroups] = useState<
    {
      exerciseName: string;
      sets: { setNumber: number; weightKg: string; reps: string; completed: boolean }[];
    }[]
  >([]);
  const [isSavingLogEdit, setIsSavingLogEdit] = useState(false);

  const filteredRecentSessions = recentSessions.filter((sess) => {
    if (!selectedCalendarItem?.isoDate || !sess?.started_at) return false;
    return toLocalDateKey(sess.started_at) === selectedCalendarItem.isoDate;
  });

  useEffect(() => {
    const unsubscribe = workoutService.subscribeActiveSession((session) => {
      setActiveSession(session);
    });
    return unsubscribe;
  }, []);

  const loadWorkoutData = useCallback(async () => {
    try {
      await workoutService.syncCurrentUserScope();
      const currentActive = workoutService.getActiveSession();
      setActiveSession(currentActive);

      const historyPromise = workoutService.getWorkoutHistory(100);
      const splitsPromise = workoutService.getCustomSplits();
      const exercisesPromise = exercisesLoadedRef.current
        ? Promise.resolve(null)
        : exerciseService.getAll();

      const [history, savedSplits, exercises] = await Promise.all([
        historyPromise,
        splitsPromise,
        exercisesPromise,
      ]);

      const safeHistory = history || [];
      setRecentSessions(safeHistory);
      syncCalendarWithHistory(safeHistory);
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
  }, [syncCalendarWithHistory]);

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

  const sessionMuscleBreakdown = useMemo(() => {
    if (selectedLogGroups.length === 0) {
      return {
        items: [] as { name: string; pct: number }[],
        bodyData: [] as ExtendedBodyPart[],
      };
    }

    const categoryScores = new Map<string, number>();
    const slugIntensity = new Map<Slug, number>();

    for (const group of selectedLogGroups) {
      const ex = exerciseByNameMap.get(group.exerciseName.toLowerCase());
      if (!ex) continue;

      const completedCount = group.sets.filter((s) => s.completed).length;
      const setWeight = completedCount > 0 ? completedCount : Math.max(1, group.sets.length);

      const primaryList = Array.isArray(ex.primary_muscles) ? ex.primary_muscles : [];
      const secondaryList = Array.isArray(ex.secondary_muscles) ? ex.secondary_muscles : [];

      for (const raw of primaryList) {
        const { category, slugs } = mapMuscleToCategoryAndSlugs(raw);
        categoryScores.set(category, (categoryScores.get(category) ?? 0) + setWeight);
        for (const slug of slugs) {
          slugIntensity.set(slug, 2);
        }
      }

      for (const raw of secondaryList) {
        const { category, slugs } = mapMuscleToCategoryAndSlugs(raw);
        categoryScores.set(category, (categoryScores.get(category) ?? 0) + setWeight * 0.5);
        for (const slug of slugs) {
          if (!slugIntensity.has(slug)) {
            slugIntensity.set(slug, 1);
          }
        }
      }
    }

    const entries = Array.from(categoryScores.entries()).sort((a, b) => b[1] - a[1]);
    const totalScore = entries.reduce((sum, [, val]) => sum + val, 0);

    if (totalScore <= 0) {
      return {
        items: [] as { name: string; pct: number }[],
        bodyData: [] as ExtendedBodyPart[],
      };
    }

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
  }, [selectedLogGroups, exerciseByNameMap]);

  const handleOpenLogDetail = useCallback(
    (sess: any) => {
      Haptics.selectionAsync();
      const rawSets = sess?.id ? workoutService.getSessionSets(sess.id) : [];
      const matchingRoutine = customRoutines.find(
        (r) =>
          r.title.trim().toLowerCase() ===
          String(sess?.title || '').trim().toLowerCase()
      );
      const primaryFallbackName =
        matchingRoutine?.defaultExercises?.[0] || sess?.title || 'Exercise 1';

      const groupedMap = new Map<
        string,
        { setNumber: number; weightKg: number; reps: number; completed: boolean }[]
      >();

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

      const groups = Array.from(groupedMap.entries()).map(([exerciseName, sets]) => ({
        exerciseName,
        sets: sets.sort((a, b) => a.setNumber - b.setNumber),
      }));

      setIsEditingLog(false);
      setSelectedLogGroups(groups);
      setSelectedLogSession(sess);
    },
    [customRoutines]
  );

  const handleStartEditLog = () => {
    if (!selectedLogSession) return;
    Haptics.selectionAsync();
    setEditLogTitle(selectedLogSession.title || 'Workout Session');
    setEditLogGroups(
      selectedLogGroups.map((g) => ({
        exerciseName: g.exerciseName,
        sets: g.sets.map((s) => ({
          setNumber: s.setNumber,
          weightKg: String(s.weightKg),
          reps: String(s.reps),
          completed: s.completed,
        })),
      }))
    );
    setIsEditingLog(true);
  };

  const handleSaveLogEdit = async () => {
    if (!selectedLogSession || isSavingLogEdit) return;
    setIsSavingLogEdit(true);
    try {
      const normalizedGroups = editLogGroups.map((g) => ({
        exerciseName: g.exerciseName,
        sets: g.sets.map((s) => ({
          setNumber: s.setNumber,
          weightKg: parseFloat(s.weightKg) || 0,
          reps: parseInt(s.reps, 10) || 0,
          completed: s.completed,
        })),
      }));

      const { totalVolumeKg, completedSetsCount } =
        await workoutService.updateWorkoutSession({
          id: selectedLogSession.id,
          title: editLogTitle,
          groups: normalizedGroups,
        });

      const updatedTitle = editLogTitle.trim() || 'Workout Session';
      setSelectedLogGroups(normalizedGroups);
      setSelectedLogSession((prev: any) =>
        prev
          ? {
            ...prev,
            title: updatedTitle,
            total_volume_kg: totalVolumeKg,
            completed_sets_count: completedSetsCount,
          }
          : prev
      );
      setRecentSessions((prev) =>
        prev.map((item) =>
          item.id === selectedLogSession.id
            ? {
              ...item,
              title: updatedTitle,
              total_volume_kg: totalVolumeKg,
              completed_sets_count: completedSetsCount,
            }
            : item
        )
      );
      setIsEditingLog(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setIsSavingLogEdit(false);
    }
  };

  const confirmDeleteHistorySession = async () => {
    if (!historyToDelete) return;
    const target = historyToDelete;
    setHistoryToDelete(null);
    setSelectedLogSession(null);
    setIsEditingLog(false);
    await workoutService.deleteWorkoutSession(target.id);
    setRecentSessions((prev) => {
      const next = prev.filter((item) => item.id !== target.id);
      syncCalendarWithHistory(next);
      return next;
    });
  };

  const handleResumeSession = () => {
    if (!activeSession) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const savedExercises = workoutService.getActiveSessionExercises();
    router.push({
      pathname: '/workout-active',
      params: {
        resume: 'true',
        sessionId: activeSession.id,
        title: activeSession.title || 'Workout Session',
        ...(savedExercises.length > 0
          ? { exercises: JSON.stringify(savedExercises) }
          : {}),
      },
    });
  };

  const handleStartPreset = (preset: CustomSplitItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push({
      pathname: '/workout-active',
      params: {
        title: preset.title,
        exercises: JSON.stringify(preset.defaultExercises),
      },
    });
  };

  const handleOpenAddRoutine = () => {
    Haptics.selectionAsync();
    router.push('/add-routine');
  };

  const handleEditRoutine = (routine: CustomSplitItem) => {
    Haptics.selectionAsync();
    router.push({
      pathname: '/add-routine',
      params: {
        routineId: routine.id,
        title: routine.title,
        exercises: JSON.stringify(routine.defaultExercises),
      },
    });
  };

  const handleDeleteRoutine = (routine: CustomSplitItem) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    setRoutineToDelete(routine);
  };

  const confirmDeleteRoutine = async () => {
    if (!routineToDelete) return;
    const target = routineToDelete;
    setRoutineToDelete(null);
    await workoutService.deleteCustomSplit(target.id);
    setCustomRoutines((prev) => prev.filter((r) => r.id !== target.id));
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {/* 1. Cohesive Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Workout</Text>
      </View>

      {/* Top Segmented Switcher: Train vs Routine */}
      <View style={styles.tabSwitchContainer}>
        <View style={styles.tabSwitchTrack}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              if (activeTab !== 'train') {
                Haptics.selectionAsync();
                setActiveTab('train');
              }
            }}
            style={[
              styles.tabSwitchBtn,
              activeTab === 'train' && styles.tabSwitchBtnActive,
            ]}>
            <Text
              style={[
                styles.tabSwitchText,
                activeTab === 'train' && styles.tabSwitchTextActive,
              ]}>
              Train
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              if (activeTab !== 'routine') {
                Haptics.selectionAsync();
                setActiveTab('routine');
              }
            }}
            style={[
              styles.tabSwitchBtn,
              activeTab === 'routine' && styles.tabSwitchBtnActive,
            ]}>
            <Text
              style={[
                styles.tabSwitchText,
                activeTab === 'routine' && styles.tabSwitchTextActive,
              ]}>
              Routine
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + (activeSession ? 136 : 96) },
        ]}>
        {activeTab === 'train' ? (
          <>
            {/* 2. Swipeable Weekly Calendar Strip */}
            <View
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0 && Math.abs(w - calendarWidth) > 1) {
                  setCalendarWidth(w);
                }
              }}
              style={styles.calendarPagerWrap}>
              <FlatList
                data={weeks}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                initialScrollIndex={CURRENT_WEEK_INDEX}
                keyExtractor={(_, weekIdx) => `week-${weekIdx}`}
                getItemLayout={(_, index) => ({
                  length: calendarWidth,
                  offset: calendarWidth * index,
                  index,
                })}
                onMomentumScrollEnd={(e) => {
                  if (calendarWidth <= 0) return;
                  const page = Math.round(
                    e.nativeEvent.contentOffset.x / calendarWidth
                  );
                  changeWeekPage(page);
                }}
                renderItem={({ item: weekDays, index: weekIdx }) => (
                  <View style={[styles.calendarStrip, { width: calendarWidth }]}>
                    {weekDays.map((cal, idx) => {
                      const isActive =
                        weekIdx === currentWeekPage && selectedCalendarDay === idx;
                      return (
                        <TouchableOpacity
                          key={cal.isoDate}
                          activeOpacity={0.75}
                          onPress={() => selectDay(idx, weekIdx)}
                          style={[
                            styles.calendarCell,
                            isActive ? styles.calendarCellActive : null,
                          ]}>
                          <Text
                            style={[
                              styles.calendarDayText,
                              isActive ? styles.calendarDayTextActive : null,
                            ]}>
                            {cal.day}
                          </Text>
                          <Text
                            style={[
                              styles.calendarDateText,
                              isActive ? styles.calendarDateTextActive : null,
                            ]}>
                            {cal.date}
                          </Text>
                          <View
                            style={[
                              styles.calendarDot,
                              cal.hasWorkout ? styles.calendarDotActive : null,
                            ]}
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              />
            </View>

            {/* Active Session Resume Banner */}
            {activeSession && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleResumeSession}
                style={styles.activeBanner}>
                <View style={styles.activeBannerLeft}>
                  <View style={styles.liveDotOuter}>
                    <View style={styles.liveDotInner} />
                  </View>
                  <View style={styles.flexOne}>
                    <Text style={styles.activeBannerLabel}>IN PROGRESS</Text>
                    <Text style={styles.activeBannerTitle} numberOfLines={1}>
                      {activeSession.title || 'Active Workout'}
                    </Text>
                  </View>
                </View>
                <View style={styles.resumeBadge}>
                  <Text style={styles.resumeBadgeText}>Resume</Text>
                  <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
            )}

            {/* 3. Primary Actions Grid */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>SESSION ACTIONS</Text>

              <View style={styles.actionGrid}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={startNewWorkout}
                  style={[styles.actionCard, styles.actionCardPrimary]}>
                  <LinearGradient
                    colors={[...GRADIENTS.cardGlow]}
                    locations={[0, 0.5, 1]}
                    start={{ x: 1, y: 0 }}
                    end={{ x: 0, y: 1 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                  <Ionicons name="add" size={22} color="#BE3144" />
                  <View style={styles.actionTextCol}>
                    <Text style={[styles.actionCardTitle, styles.actionCardTitlePrimary]}>
                      New Session
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#BE3144" />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={browseExerciseList}
                  style={styles.actionCard}>
                  <Ionicons name="albums-outline" size={21} color="#E4E4E7" />
                  <View style={styles.actionTextCol}>
                    <Text style={styles.actionCardTitle}>Exercise Library</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#52525B" />
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. Workout History for Selected Date */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabelNoMargin}>HISTORY</Text>
              </View>

              {isInitialLoading && recentSessions.length === 0 ? (
                <View style={{ gap: 10 }}>
                  <SkeletonCard height={68}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ gap: 6, flex: 1 }}>
                        <Skeleton width="52%" height={15} />
                        <Skeleton width="34%" height={12} />
                      </View>
                      <Skeleton width={64} height={24} borderRadius={8} />
                    </View>
                  </SkeletonCard>
                  <SkeletonCard height={68}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ gap: 6, flex: 1 }}>
                        <Skeleton width="46%" height={15} />
                        <Skeleton width="30%" height={12} />
                      </View>
                      <Skeleton width={64} height={24} borderRadius={8} />
                    </View>
                  </SkeletonCard>
                </View>
              ) : filteredRecentSessions.length === 0 ? (
                <View style={styles.emptyLogCard}>
                  <Text style={styles.emptyLogTitle}>No workouts</Text>
                  <Text style={styles.emptyLogSub}>
                    Swipe or tap another date with a red dot to view sessions.
                  </Text>
                </View>
              ) : (
                <View style={styles.logList}>
                  {filteredRecentSessions.map((sess, idx, arr) => {
                    const isLast = idx === arr.length - 1;
                    const durationMin = Math.max(
                      1,
                      Math.round((Number(sess.duration_seconds) || 0) / 60)
                    );
                    const volumeKg = Number(sess.total_volume_kg) || 0;

                    return (
                      <TouchableOpacity
                        key={sess.id || idx}
                        activeOpacity={0.75}
                        onPress={() => handleOpenLogDetail(sess)}
                        style={[styles.logRowCard, !isLast && styles.listRowDivider]}>
                        <View style={styles.flexOne}>
                          <Text style={styles.logTitle} numberOfLines={1}>
                            {sess.title || 'Workout Session'}
                          </Text>
                          <Text style={styles.logMeta}>
                            {durationMin} min
                          </Text>
                        </View>

                        <View style={styles.logVolumeRow}>
                          <View style={styles.logVolumeCol}>
                            <Text style={styles.logVolumeValue}>
                              {volumeKg.toLocaleString()}
                            </Text>
                            <Text style={styles.logVolumeUnit}>KG VOL</Text>
                          </View>
                          <Ionicons name="chevron-forward" size={14} color="#52525B" />
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        ) : (
          /* Routine Tab Content */
          <View style={styles.sectionBlock}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleOpenAddRoutine}
              style={styles.addSplitButton}>
              <Ionicons name="add" size={18} color="#BE3144" />
              <Text style={styles.addSplitButtonText}>Add Routine</Text>
            </TouchableOpacity>

            {isInitialLoading && customRoutines.length === 0 ? (
              <SkeletonCard height={116}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Skeleton width={74} height={20} borderRadius={6} />
                  <Skeleton width={48} height={14} />
                </View>
                <Skeleton width="58%" height={18} style={{ marginTop: 12 }} />
                <Skeleton width="76%" height={13} style={{ marginTop: 6 }} />
              </SkeletonCard>
            ) : customRoutines.length === 0 ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleOpenAddRoutine}
                style={styles.emptyLogCard}>
                <Text style={styles.emptyLogTitle}>No routines yet</Text>
                <Text style={styles.emptyLogSub}>
                  {'Tap "Add Routine" above to build your own custom workout routine.'}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.splitList}>
                {customRoutines.map((routine) => {
                  const visibleExercises = routine.defaultExercises.slice(0, 3);
                  const extraCount =
                    routine.defaultExercises.length - visibleExercises.length;

                  return (
                    <View key={routine.id} style={styles.splitCard}>
                      <View style={styles.splitMainRow}>
                        <View style={styles.flexOne}>
                          <Text style={styles.splitTitle}>{routine.title}</Text>
                          <Text style={styles.splitSubtitle} numberOfLines={1}>
                            {routine.defaultExercises.length}{' '}
                            {routine.defaultExercises.length === 1
                              ? 'exercise'
                              : 'exercises'}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => {
                            Haptics.selectionAsync();
                            setMenuRoutine(routine);
                          }}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          activeOpacity={0.7}
                          style={styles.routineMenuBtn}>
                          <Ionicons
                            name="ellipsis-horizontal"
                            size={18}
                            color="#A1A1AA"
                          />
                        </TouchableOpacity>
                      </View>

                      {visibleExercises.length > 0 && (
                        <View style={styles.splitChipsRow}>
                          {visibleExercises.map((ex, i) => (
                            <View key={i} style={styles.splitExercisePill}>
                              <Text style={styles.splitExercisePillText}>{ex}</Text>
                            </View>
                          ))}
                          {extraCount > 0 && (
                            <View style={styles.splitExercisePill}>
                              <Text style={styles.splitExercisePillText}>
                                +{extraCount} more
                              </Text>
                            </View>
                          )}
                        </View>
                      )}

                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => handleStartPreset(routine)}
                        style={styles.routinePlayBtnWrapper}>
                        <LinearGradient
                          colors={[...GRADIENTS.primaryCtaSoft]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={styles.splitPlayButton}>
                          <Ionicons name="play" size={14} color="#FFFFFF" />
                          <Text style={styles.splitPlayButtonText}>Start Routine</Text>
                        </LinearGradient>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Routine Three-Dots Slide-Up Bottom Sheet (Edit / Delete) */}
      <ActionSheetModal
        visible={menuRoutine !== null}
        title={menuRoutine?.title}
        onClose={() => setMenuRoutine(null)}
        items={[
          {
            label: 'Edit Routine',
            icon: 'pencil-outline',
            onPress: () => {
              if (menuRoutine) handleEditRoutine(menuRoutine);
            },
          },
          {
            label: 'Delete Routine',
            icon: 'close',
            destructive: true,
            onPress: () => {
              if (menuRoutine) handleDeleteRoutine(menuRoutine);
            },
          },
        ]}
      />

      {/* Reusable Dark Confirmation Modal for Deleting Routine */}
      <ConfirmModal
        visible={routineToDelete !== null}
        title="Hapus Routine?"
        message={`Yakin ingin menghapus "${routineToDelete?.title || ''}" dari daftar routine kamu?`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        destructive
        icon="trash-outline"
        onConfirm={confirmDeleteRoutine}
        onCancel={() => setRoutineToDelete(null)}
      />

      {/* Session History Detail Modal */}
      <Modal
        visible={selectedLogSession !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setIsEditingLog(false);
          setSelectedLogSession(null);
        }}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.flexOne}>
                {isEditingLog ? (
                  <TextInput
                    value={editLogTitle}
                    onChangeText={setEditLogTitle}
                    placeholder="Workout title"
                    placeholderTextColor="#52525B"
                    style={styles.modalEditTitleInput}
                    selectionColor="#BE3144"
                  />
                ) : (
                  <Text style={styles.modalTitle} numberOfLines={1}>
                    {selectedLogSession?.title || 'Workout Session'}
                  </Text>
                )}
                <Text style={styles.modalSubtitle}>
                  {formatSessionDetailDate(
                    selectedLogSession?.completed_at || selectedLogSession?.started_at
                  )}
                </Text>
              </View>

              {!isEditingLog && (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setHistoryMenuOpen(true);
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.modalCloseBtn}>
                  <Ionicons name="ellipsis-horizontal" size={18} color="#A1A1AA" />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => {
                  setIsEditingLog(false);
                  setSelectedLogSession(null);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.modalCloseBtn}>
                <Ionicons name="close" size={18} color="#A1A1AA" />
              </TouchableOpacity>
            </View>

            {/* Summary Metrics Grid: Row 1 (Time | Exercises | Volume), Row 2 (Sets | Reps) */}
            <View style={styles.modalMetricsContainer}>
              <View style={styles.modalMetricsRow}>
                <View style={styles.modalMetricCol}>
                  <Text style={styles.modalMetricLabel}>TIME</Text>
                  <Text style={styles.modalMetricValue}>
                    {formatDurationVerbose(
                      Number(selectedLogSession?.duration_seconds) || 0
                    )}
                  </Text>
                </View>

                <View style={styles.modalMetricCol}>
                  <Text style={styles.modalMetricLabel}>EXERCISES</Text>
                  <Text style={styles.modalMetricValue}>
                    {selectedLogGroups.length}
                  </Text>
                </View>

                <View style={styles.modalMetricCol}>
                  <Text style={styles.modalMetricLabel}>VOLUME</Text>
                  <Text style={styles.modalMetricValue}>
                    {(Number(selectedLogSession?.total_volume_kg) || 0).toLocaleString()} kg
                  </Text>
                </View>
              </View>

              <View style={styles.modalMetricsRow}>
                <View style={styles.modalMetricCol}>
                  <Text style={styles.modalMetricLabel}>SETS</Text>
                  <Text style={styles.modalMetricValue}>
                    {selectedLogGroups.length > 0
                      ? selectedLogGroups.reduce(
                        (sum, g) => sum + g.sets.filter((s) => s.completed).length,
                        0
                      )
                      : Number(selectedLogSession?.completed_sets_count) || 0}
                  </Text>
                </View>

                <View style={styles.modalMetricCol}>
                  <Text style={styles.modalMetricLabel}>REPS</Text>
                  <Text style={styles.modalMetricValue}>
                    {selectedLogGroups.reduce(
                      (sum, g) =>
                        sum +
                        g.sets
                          .filter((s) => s.completed)
                          .reduce((rSum, s) => rSum + s.reps, 0),
                      0
                    )}
                  </Text>
                </View>

                <View style={styles.modalMetricCol} />
              </View>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={styles.modalBody}
              contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              {selectedLogGroups.length === 0 ? (
                <View style={styles.modalEmptyBox}>
                  <Ionicons name="barbell-outline" size={22} color="#52525B" />
                  <Text style={styles.modalEmptyTitle}>No detailed sets logged</Text>
                  <Text style={styles.modalEmptySub}>
                    {selectedLogSession?.notes ||
                      'Check off sets (✓) with KG & REPS during a workout to see per-set history here.'}
                  </Text>
                </View>
              ) : (
                <>
                  {sessionMuscleBreakdown.items.length > 0 && (
                    <View style={styles.modalMuscleCard}>
                      <View style={styles.modalMuscleListCol}>
                        <Text style={styles.modalMuscleHeading}>Muscles Worked</Text>
                        <View style={styles.modalMuscleRows}>
                          {sessionMuscleBreakdown.items.map((item) => (
                            <View key={item.name} style={styles.modalMuscleRow}>
                              <Text style={styles.modalMuscleName}>{item.name}</Text>
                              <Text style={styles.modalMusclePct}>{item.pct}%</Text>
                            </View>
                          ))}
                        </View>
                      </View>

                      <View style={styles.modalBodyVizRow}>
                        <Body
                          data={sessionMuscleBreakdown.bodyData}
                          side="front"
                          gender="male"
                          scale={0.38}
                          colors={['rgba(190, 49, 68, 0.45)', '#BE3144']}
                          defaultFill="#22222A"
                          defaultStroke="#33333D"
                          border="none"
                        />
                        <Body
                          data={sessionMuscleBreakdown.bodyData}
                          side="back"
                          gender="male"
                          scale={0.38}
                          colors={['rgba(190, 49, 68, 0.45)', '#BE3144']}
                          defaultFill="#22222A"
                          defaultStroke="#33333D"
                          border="none"
                        />
                      </View>
                    </View>
                  )}

                  {selectedLogGroups.map((group, gIdx) => {
                    const thumbUrl =
                      exerciseImageMap[group.exerciseName.toLowerCase()] ?? null;

                    return (
                      <View key={`${group.exerciseName}_${gIdx}`} style={styles.modalGroupCard}>
                        <View style={styles.modalGroupHeader}>
                          <View style={styles.modalGroupThumb}>
                            {thumbUrl ? (
                              <Image
                                source={{ uri: thumbUrl }}
                                style={styles.modalGroupThumbImage}
                                contentFit="cover"
                                autoplay={false}
                              />
                            ) : (
                              <Ionicons name="barbell-outline" size={18} color="#BE3144" />
                            )}
                          </View>
                          <Text style={styles.modalGroupTitle} numberOfLines={2}>
                            {group.exerciseName}
                          </Text>
                        </View>
                        <View style={styles.modalSetHeader}>
                          <Text style={[styles.modalSetHeaderText, { width: 42 }]}>SET</Text>
                          <Text style={[styles.modalSetHeaderText, { flex: 1 }]}>WEIGHT</Text>
                          <Text style={[styles.modalSetHeaderText, { flex: 1 }]}>REPS</Text>
                          <Text style={[styles.modalSetHeaderText, { width: 52, textAlign: 'right' }]}>
                            STATUS
                          </Text>
                        </View>
                        {isEditingLog ? (
                          (editLogGroups[gIdx]?.sets || []).map((s, sIdx) => (
                            <View key={s.setNumber} style={styles.modalSetRow}>
                              <Text style={[styles.modalSetCell, { width: 42, color: '#A1A1AA' }]}>
                                {s.setNumber}
                              </Text>
                              <View style={{ flex: 1, paddingRight: 8 }}>
                                <TextInput
                                  value={s.weightKg}
                                  onChangeText={(val) =>
                                    setEditLogGroups((prev) =>
                                      prev.map((grp, i) =>
                                        i === gIdx
                                          ? {
                                            ...grp,
                                            sets: grp.sets.map((st, j) =>
                                              j === sIdx ? { ...st, weightKg: val } : st
                                            ),
                                          }
                                          : grp
                                      )
                                    )
                                  }
                                  keyboardType="numeric"
                                  style={styles.modalEditSetInput}
                                  selectionColor="#BE3144"
                                />
                              </View>
                              <View style={{ flex: 1, paddingRight: 8 }}>
                                <TextInput
                                  value={s.reps}
                                  onChangeText={(val) =>
                                    setEditLogGroups((prev) =>
                                      prev.map((grp, i) =>
                                        i === gIdx
                                          ? {
                                            ...grp,
                                            sets: grp.sets.map((st, j) =>
                                              j === sIdx ? { ...st, reps: val } : st
                                            ),
                                          }
                                          : grp
                                      )
                                    )
                                  }
                                  keyboardType="numeric"
                                  style={styles.modalEditSetInput}
                                  selectionColor="#BE3144"
                                />
                              </View>
                              <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={() =>
                                  setEditLogGroups((prev) =>
                                    prev.map((grp, i) =>
                                      i === gIdx
                                        ? {
                                          ...grp,
                                          sets: grp.sets.map((st, j) =>
                                            j === sIdx
                                              ? { ...st, completed: !st.completed }
                                              : st
                                          ),
                                        }
                                        : grp
                                    )
                                  )
                                }
                                style={{ width: 52, alignItems: 'flex-end' }}>
                                <Ionicons
                                  name={s.completed ? 'checkmark-circle' : 'ellipse-outline'}
                                  size={18}
                                  color={s.completed ? '#10B981' : '#52525B'}
                                />
                              </TouchableOpacity>
                            </View>
                          ))
                        ) : (
                          group.sets.map((s) => (
                            <View key={s.setNumber} style={styles.modalSetRow}>
                              <Text style={[styles.modalSetCell, { width: 42, color: '#A1A1AA' }]}>
                                {s.setNumber}
                              </Text>
                              <Text style={[styles.modalSetCell, { flex: 1 }]}>
                                {s.weightKg} kg
                              </Text>
                              <Text style={[styles.modalSetCell, { flex: 1 }]}>
                                {s.reps} reps
                              </Text>
                              <View style={{ width: 52, alignItems: 'flex-end' }}>
                                <Ionicons
                                  name={s.completed ? 'checkmark-circle' : 'ellipse-outline'}
                                  size={15}
                                  color={s.completed ? '#10B981' : '#52525B'}
                                />
                              </View>
                            </View>
                          ))
                        )}
                      </View>
                    );
                  })}
                </>
              )}
            </ScrollView>

            {isEditingLog && (
              <View style={styles.modalEditActionsRow}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setIsEditingLog(false)}
                  style={styles.modalEditCancelBtn}>
                  <Text style={styles.modalEditCancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleSaveLogEdit}
                  disabled={isSavingLogEdit}
                  style={styles.modalEditSaveBtn}>
                  <Text style={styles.modalEditSaveText}>
                    {isSavingLogEdit ? 'Saving...' : 'Save Changes'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* History Item Three-Dots Slide-Up Menu (Edit / Delete) */}
      <ActionSheetModal
        visible={historyMenuOpen}
        title={selectedLogSession?.title || 'Workout Session'}
        onClose={() => setHistoryMenuOpen(false)}
        items={[
          {
            label: 'Edit Workout',
            icon: 'pencil-outline',
            onPress: handleStartEditLog,
          },
          {
            label: 'Delete Workout',
            icon: 'close',
            destructive: true,
            onPress: () => {
              if (selectedLogSession) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                setHistoryToDelete(selectedLogSession);
              }
            },
          },
        ]}
      />

      {/* Confirm Delete History Session */}
      <ConfirmModal
        visible={historyToDelete !== null}
        title="Hapus History Workout?"
        message={`Yakin ingin menghapus "${historyToDelete?.title || 'Workout Session'}" dari riwayat latihan?`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        destructive
        icon="trash-outline"
        backgroundColor="#000000"
        onConfirm={confirmDeleteHistorySession}
        onCancel={() => setHistoryToDelete(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  flexOne: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
    backgroundColor: '#000000',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  tabSwitchContainer: {
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: '#18181A',
  },
  tabSwitchTrack: {
    flexDirection: 'row',
  },
  tabSwitchBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabSwitchBtnActive: {
    borderBottomColor: '#BE3144',
  },
  tabSwitchText: {
    color: '#71717A',
    fontSize: 15,
    fontWeight: '600',
  },
  tabSwitchTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  calendarPagerWrap: {
    marginBottom: 20,
  },
  calendarStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  calendarCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  calendarCellActive: {
    backgroundColor: '#141418',
    borderColor: '#141418',
  },
  calendarDayText: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  calendarDayTextActive: {
    color: '#E4E4E7',
  },
  calendarDateText: {
    color: '#A1A1AA',
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  calendarDateTextActive: {
    color: '#FFFFFF',
  },
  calendarDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'transparent',
  },
  calendarDotActive: {
    backgroundColor: '#BE3144',
  },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(190, 49, 68, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.32)',
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 22,
  },
  activeBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },
  liveDotOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(190, 49, 68, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDotInner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#BE3144',
  },
  activeBannerLabel: {
    color: '#E63950',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  activeBannerTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 1,
  },
  resumeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#BE3144',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  resumeBadgeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  sectionBlock: {
    marginBottom: 24,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionLabel: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 10,
  },
  sectionLabelNoMargin: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  sectionMetaNoMargin: {
    color: '#52525B',
    fontSize: 11,
    fontWeight: '600',
  },
  addSplitButton: {
    width: '100%',
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0D0A0B',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.35)',
    borderRadius: 14,
    borderCurve: 'continuous',
    marginBottom: 14,
  },
  addSplitButtonText: {
    color: '#F4F4F5',
    fontSize: 14,
    fontWeight: '700',
  },
  actionGrid: {
    flexDirection: 'column',
    gap: 10,
  },
  actionCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#1C1C20',
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 15,
    overflow: 'hidden',
  },
  actionCardPrimary: {
    borderColor: 'rgba(190, 49, 68, 0.35)',
    backgroundColor: '#0D0A0B',
  },
  actionTextCol: {
    flex: 1,
  },
  actionCardTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  actionCardTitlePrimary: {
    color: '#BE3144',
  },
  actionCardSub: {
    color: '#71717A',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 3,
    lineHeight: 16,
  },
  splitList: {
    gap: 12,
  },
  splitCard: {
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#1C1C20',
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 15,
  },
  listRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1E1E24',
  },
  splitTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  splitTopLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splitTagBadge: {
    backgroundColor: '#141418',
    borderWidth: 1,
    borderColor: '#242429',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderCurve: 'continuous',
  },
  splitTagBadgeCustom: {
    backgroundColor: 'rgba(190, 49, 68, 0.15)',
    borderColor: 'rgba(190, 49, 68, 0.38)',
  },
  splitTagText: {
    color: '#A1A1AA',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  splitTagTextCustom: {
    color: '#E63950',
  },
  deleteSplitBtn: {
    padding: 2,
  },
  splitDurationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  splitDurationText: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  splitMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 10,
  },
  routineMenuBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -2,
    marginRight: -4,
  },
  splitTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  splitSubtitle: {
    color: '#71717A',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  routinePlayBtnWrapper: {
    width: '100%',
    marginTop: 14,
  },
  splitPlayButton: {
    width: '100%',
    height: 42,
    borderRadius: 11,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  splitPlayButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  splitChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  splitExercisePill: {
    backgroundColor: '#111114',
    borderWidth: 1,
    borderColor: '#1E1E24',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderCurve: 'continuous',
  },
  splitExercisePillText: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '600',
  },
  emptyLogCard: {
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  emptyLogTitle: {
    color: '#D4D4D8',
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyLogSub: {
    color: '#71717A',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 260,
  },
  logList: {
    gap: 2,
  },
  logRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  logTitle: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontSize: 14,
  },
  logMeta: {
    fontFamily: FONTS.medium,
    color: '#71717A',
    fontSize: 11,
    marginTop: 2,
  },
  logVolumeCol: {
    alignItems: 'flex-end',
  },
  logVolumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logVolumeValue: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  logVolumeUnit: {
    color: '#BE3144',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#0A0A0D',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: '#222228',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    maxHeight: '78%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 10,
  },
  modalMetricsContainer: {
    paddingVertical: 10,
    gap: 12,
  },
  modalMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalMetricCol: {
    flex: 1,
    alignItems: 'center',
  },
  modalMetricLabel: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  modalMetricValue: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  modalTitle: {
    fontFamily: FONTS.extrabold,
    color: '#FFFFFF',
    fontSize: 18,
  },
  modalSubtitle: {
    fontFamily: FONTS.medium,
    color: '#8E8E93',
    fontSize: 12,
    marginTop: 3,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#16161B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    marginTop: 14,
  },
  modalEmptyBox: {
    backgroundColor: '#111115',
    borderWidth: 1,
    borderColor: '#1E1E24',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  modalEmptyTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  modalEmptySub: {
    color: '#8E8E93',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  modalMuscleCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#111115',
    borderWidth: 1,
    borderColor: '#1E1E24',
    borderRadius: 16,
    padding: 14,
  },
  modalMuscleListCol: {
    flex: 1,
  },
  modalMuscleHeading: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  modalMuscleRows: {
    gap: 7,
  },
  modalMuscleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalMuscleName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  modalMusclePct: {
    color: '#D4D4D8',
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  modalBodyVizRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modalGroupCard: {
    backgroundColor: '#111115',
    borderWidth: 1,
    borderColor: '#1E1E24',
    borderRadius: 16,
    padding: 14,
  },
  modalGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  modalGroupThumb: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: '#16161B',
    borderWidth: 1,
    borderColor: '#24242C',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modalGroupThumbImage: {
    width: '100%',
    height: '100%',
  },
  modalGroupTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  modalSetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1D1D24',
    marginBottom: 4,
  },
  modalSetHeaderText: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  modalSetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
  },
  modalSetCell: {
    color: '#E4E4E7',
    fontSize: 13,
    fontWeight: '700',
  },
  modalEditTitleInput: {
    color: '#FFFFFF',
    fontFamily: FONTS.extrabold,
    fontSize: 17,
    backgroundColor: '#141418',
    borderWidth: 1,
    borderColor: '#27272E',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  modalEditSetInput: {
    height: 34,
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#27272E',
    borderRadius: 8,
    paddingHorizontal: 8,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  modalEditActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1C1C22',
  },
  modalEditCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#16161B',
    borderWidth: 1,
    borderColor: '#27272E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalEditCancelText: {
    color: '#D4D4D8',
    fontSize: 14,
    fontWeight: '700',
  },
  modalEditSaveBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#BE3144',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalEditSaveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
