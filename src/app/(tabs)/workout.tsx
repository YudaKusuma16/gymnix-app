import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import { useWorkoutHub } from '@/features/workout/hooks/useWorkoutHub';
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
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const [allExercises, setAllExercises] = useState<ExerciseItem[]>(() =>
    exerciseService.getCachedSync()
  );
  const exercisesLoadedRef = useRef(allExercises.length > 0);
  const [customRoutines, setCustomRoutines] = useState<CustomSplitItem[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'train' | 'routine'>('train');
  const [menuRoutine, setMenuRoutine] = useState<CustomSplitItem | null>(null);

  useEffect(() => {
    const unsubscribe = workoutService.subscribeActiveSession((session) => {
      setActiveSession(session);
    });
    return unsubscribe;
  }, []);

  const loadWorkoutData = useCallback(async () => {
    try {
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
    Alert.alert(
      'Hapus Routine?',
      `Yakin ingin menghapus "${routine.title}" dari daftar routine kamu?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            await workoutService.deleteCustomSplit(routine.id);
            setCustomRoutines((prev) => prev.filter((r) => r.id !== routine.id));
          },
        },
      ]
    );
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
                    onPress={() => selectDay(idx)}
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
                    colors={[
                      'rgba(190, 49, 68, 0.2)',
                      'rgba(190, 49, 68, 0.03)',
                      'transparent',
                    ]}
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
                <Text style={styles.sectionLabelNoMargin}>RECENT LOGS</Text>
                <Text style={styles.sectionMetaNoMargin}>
                  {recentSessions.length > 0
                    ? `Last ${Math.min(recentSessions.length, 5)} sessions`
                    : 'No logs yet'}
                </Text>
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
              ) : recentSessions.length === 0 ? (
                <View style={styles.emptyLogCard}>
                  <Text style={styles.emptyLogTitle}>No completed sessions yet</Text>
                  <Text style={styles.emptyLogSub}>
                    Completed workouts will appear here with total volume and duration.
                  </Text>
                </View>
              ) : (
                <View style={styles.logList}>
                  {recentSessions.slice(0, 5).map((sess, idx, arr) => {
                    const isLast = idx === arr.length - 1;
                    const dateObj = sess.started_at
                      ? new Date(sess.started_at)
                      : new Date();
                    const dateFormatted = dateObj.toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    });
                    const durationMin = Math.max(
                      1,
                      Math.round((Number(sess.duration_seconds) || 0) / 60)
                    );
                    const volumeKg = Number(sess.total_volume_kg) || 0;

                    return (
                      <View
                        key={sess.id || idx}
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

                        <View style={styles.logVolumeCol}>
                          <Text style={styles.logVolumeValue}>
                            {volumeKg.toLocaleString()}
                          </Text>
                          <Text style={styles.logVolumeUnit}>KG VOL</Text>
                        </View>
                      </View>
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
                          colors={['#E63950', '#BE3144']}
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
      <Modal
        visible={menuRoutine !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setMenuRoutine(null)}>
        <Pressable
          style={styles.routineMenuBackdrop}
          onPress={() => setMenuRoutine(null)}>
          <Pressable
            style={[
              styles.routineMenuSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
            onPress={(e) => e.stopPropagation()}>
            <View style={styles.routineMenuHandle} />

            <Text style={styles.routineMenuTitle} numberOfLines={1}>
              {menuRoutine?.title}
            </Text>

            <View style={styles.routineMenuCard}>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  const target = menuRoutine;
                  setMenuRoutine(null);
                  if (target) handleEditRoutine(target);
                }}
                style={styles.routineMenuItem}>
                <Ionicons name="pencil-outline" size={19} color="#FFFFFF" />
                <Text style={styles.routineMenuItemText}>Edit Routine</Text>
              </TouchableOpacity>

              <View style={styles.routineMenuDivider} />

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  const target = menuRoutine;
                  setMenuRoutine(null);
                  if (target) handleDeleteRoutine(target);
                }}
                style={styles.routineMenuItem}>
                <Ionicons name="close" size={20} color="#EF4444" />
                <Text style={[styles.routineMenuItemText, styles.routineMenuDeleteText]}>
                  Delete Routine
                </Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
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
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  logMeta: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  logVolumeCol: {
    alignItems: 'flex-end',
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
  routineMenuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  routineMenuSheet: {
    width: '100%',
    backgroundColor: '#161619',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    paddingTop: 10,
    paddingHorizontal: 18,
  },
  routineMenuHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#52525B',
    alignSelf: 'center',
    marginBottom: 14,
  },
  routineMenuTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 16,
  },
  routineMenuCard: {
    backgroundColor: '#1E1E22',
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  routineMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  routineMenuItemText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  routineMenuDeleteText: {
    color: '#EF4444',
  },
  routineMenuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#2A2A30',
  },
});
