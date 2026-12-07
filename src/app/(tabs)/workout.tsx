import { ActionSheetModal } from '@/components/ui/ActionSheetModal';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { FONTS } from '@/constants/typography';
import { GRADIENTS } from '@/constants/gradients';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import { toLocalDateKey, useWorkoutHub } from '@/features/workout/hooks/useWorkoutHub';
import {
  CustomSplitItem,
  LocalWorkoutSessionRow,
  workoutService,
} from '@/features/workout/services/workoutService';
import * as Haptics from '@/utils/haptics';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatLocalShortDate(input?: string): string {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export default function WorkoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    calendarDays,
    selectedCalendarDay,
    selectDay,
    syncCalendarWithHistory,
    startNewWorkout,
    browseExerciseList,
  } = useWorkoutHub();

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

  const [showAllLogs, setShowAllLogs] = useState(false);

  const selectedCalendarItem = calendarDays[selectedCalendarDay];
  const filteredRecentSessions = showAllLogs
    ? recentSessions
    : recentSessions.filter((sess) => {
      if (!selectedCalendarItem?.isoDate || !sess?.started_at) return false;
      return toLocalDateKey(sess.started_at) === selectedCalendarItem.isoDate;
    });

  const handleSelectDay = (idx: number) => {
    setShowAllLogs(false);
    selectDay(idx);
  };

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

      const historyPromise = workoutService.getWorkoutHistory(30);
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

  const handleOpenLogDetail = useCallback((sess: any) => {
    Haptics.selectionAsync();
    const rawSets = sess?.id ? workoutService.getSessionSets(sess.id) : [];
    const groupedMap = new Map<
      string,
      { setNumber: number; weightKg: number; reps: number; completed: boolean }[]
    >();

    for (const s of rawSets) {
      const parts = String(s.logId || '').split('_log_');
      const rawKey = parts[1] || 'Primary Exercise';
      const exName = rawKey === 'primary' ? 'Primary Exercise' : rawKey;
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

    setSelectedLogGroups(groups);
    setSelectedLogSession(sess);
  }, []);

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

        <View style={styles.headerPill}>
          <Ionicons name="checkmark-done" size={13} color="#BE3144" />
          <Text style={styles.headerPillText}>
            {recentSessions.length} Logged
          </Text>
        </View>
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
            {/* 2. Weekly Calendar Strip */}
            <View style={styles.calendarStrip}>
              {calendarDays.map((cal, idx) => {
                const isActive = selectedCalendarDay === idx;
                return (
                  <TouchableOpacity
                    key={idx}
                    activeOpacity={0.75}
                    onPress={() => handleSelectDay(idx)}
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

            {/* 4. Recent Logged Sessions from Database */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabelNoMargin}>
                  {showAllLogs
                    ? 'RECENT LOGS'
                    : `LOGS • ${selectedCalendarItem?.day || ''} ${selectedCalendarItem?.date || ''}`}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setShowAllLogs((prev) => !prev);
                  }}>
                  <Text style={styles.sectionMetaAction}>
                    {showAllLogs ? 'Filter by date' : 'Show all'}
                  </Text>
                </TouchableOpacity>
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
                  <Text style={styles.emptyLogTitle}>
                    {showAllLogs
                      ? 'No completed sessions yet'
                      : `No workouts on ${selectedCalendarItem?.day || ''} ${selectedCalendarItem?.date || ''}`}
                  </Text>
                  <Text style={styles.emptyLogSub}>
                    {showAllLogs
                      ? 'Completed workouts will appear here with total volume and duration.'
                      : 'Tap another date with a red dot or tap "Show all" to view all sessions.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.logList}>
                  {filteredRecentSessions.slice(0, 10).map((sess, idx, arr) => {
                    const isLast = idx === arr.length - 1;
                    const dateFormatted = formatLocalShortDate(sess.started_at);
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
                        <View style={styles.logDateBadge}>
                          <Text style={styles.logDateText}>{dateFormatted}</Text>
                        </View>

                        <View style={styles.flexOne}>
                          <Text style={styles.logTitle} numberOfLines={1}>
                            {sess.title || 'Workout Session'}
                          </Text>
                          <Text style={styles.logMeta}>
                            {durationMin} min • Completed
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
        onRequestClose={() => setSelectedLogSession(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.flexOne}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {selectedLogSession?.title || 'Workout Session'}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {selectedLogSession?.started_at
                      ? (() => {
                        const d = new Date(selectedLogSession.started_at);
                        return Number.isNaN(d.getTime())
                          ? ''
                          : `${SHORT_DAYS[d.getDay()]}, ${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
                      })()
                      : ''}
                  {' • '}
                  {Math.max(
                    1,
                    Math.round((Number(selectedLogSession?.duration_seconds) || 0) / 60)
                  )}{' '}
                  min
                  {' • '}
                  {(Number(selectedLogSession?.total_volume_kg) || 0).toLocaleString()} kg vol
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setSelectedLogSession(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.modalCloseBtn}>
                <Ionicons name="close" size={18} color="#A1A1AA" />
              </TouchableOpacity>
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
                selectedLogGroups.map((group, gIdx) => (
                  <View key={`${group.exerciseName}_${gIdx}`} style={styles.modalGroupCard}>
                    <Text style={styles.modalGroupTitle}>{group.exerciseName}</Text>
                    <View style={styles.modalSetHeader}>
                      <Text style={[styles.modalSetHeaderText, { width: 42 }]}>SET</Text>
                      <Text style={[styles.modalSetHeaderText, { flex: 1 }]}>WEIGHT</Text>
                      <Text style={[styles.modalSetHeaderText, { flex: 1 }]}>REPS</Text>
                      <Text style={[styles.modalSetHeaderText, { width: 52, textAlign: 'right' }]}>
                        STATUS
                      </Text>
                    </View>
                    {group.sets.map((s) => (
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
                    ))}
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#121214',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#222226',
  },
  headerPillText: {
    color: '#D4D4D8',
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  calendarStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 20,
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
  logDateBadge: {
    backgroundColor: '#121216',
    borderWidth: 1,
    borderColor: '#222228',
    borderRadius: 9,
    borderCurve: 'continuous',
    paddingHorizontal: 9,
    paddingVertical: 6,
    minWidth: 50,
    alignItems: 'center',
  },
  logDateText: {
    color: '#D4D4D8',
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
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
  sectionMetaAction: {
    color: '#BE3144',
    fontSize: 12,
    fontWeight: '700',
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
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1C1C22',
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
  modalGroupCard: {
    backgroundColor: '#111115',
    borderWidth: 1,
    borderColor: '#1E1E24',
    borderRadius: 16,
    padding: 14,
  },
  modalGroupTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 10,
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
});
