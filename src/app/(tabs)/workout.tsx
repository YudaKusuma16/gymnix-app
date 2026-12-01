import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from '@/utils/haptics';
import { useWorkoutHub } from '@/features/workout/hooks/useWorkoutHub';
import {
  CustomSplitItem,
  LocalWorkoutSessionRow,
  workoutService,
} from '@/features/workout/services/workoutService';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';

const TAG_OPTIONS = [
  'CUSTOM',
  'UPPER PUSH',
  'UPPER PULL',
  'LOWER',
  'FULL BODY',
  'CORE',
];

const DURATION_OPTIONS = ['30 min', '45 min', '50 min', '60 min', '75 min'];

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
  const [customSplits, setCustomSplits] = useState<CustomSplitItem[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  // Modal state for creating a new Training Split
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newTag, setNewTag] = useState('CUSTOM');
  const [newDuration, setNewDuration] = useState('45 min');
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [selectedExercises, setSelectedExercises] = useState<string[]>([]);
  const [isSavingSplit, setIsSavingSplit] = useState(false);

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
      setCustomSplits(savedSplits || []);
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

  const filteredModalExercises = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    const source =
      allExercises.length > 0
        ? allExercises.map((e) => e.name)
        : [
            'Barbell Bench Press',
            'Incline Dumbbell Press',
            'Pullups',
            'Bent Over Barbell Row',
            'Seated Cable Rows',
            'Barbell Squat',
            'Romanian Deadlift',
            'Leg Press',
            'Overhead Press',
            'Lateral Raises',
            'Barbell Curl',
            'Triceps Pushdown',
            'Hanging Leg Raise',
            'Cable Crunch',
            'Plank',
          ];

    const uniqueNames = Array.from(new Set(source));
    if (!q) return uniqueNames.slice(0, 30);
    return uniqueNames
      .filter((name) => name.toLowerCase().includes(q))
      .slice(0, 30);
  }, [allExercises, exerciseSearch]);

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

  const handleOpenCreateModal = () => {
    Haptics.selectionAsync();
    setNewTitle('');
    setNewSubtitle('');
    setNewTag('CUSTOM');
    setNewDuration('45 min');
    setExerciseSearch('');
    setSelectedExercises([]);
    setShowCreateModal(true);
  };

  const togglePickExercise = (name: string) => {
    Haptics.selectionAsync();
    setSelectedExercises((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const handleAddCustomTypedExercise = () => {
    const trimmed = exerciseSearch.trim();
    if (!trimmed) return;
    Haptics.selectionAsync();
    if (!selectedExercises.includes(trimmed)) {
      setSelectedExercises((prev) => [...prev, trimmed]);
    }
    setExerciseSearch('');
  };

  const handleSaveCustomSplit = async () => {
    if (!newTitle.trim()) {
      Alert.alert('Nama Split Kosong', 'Masukkan nama untuk Training Split kamu.');
      return;
    }
    if (selectedExercises.length === 0) {
      Alert.alert(
        'Pilih Gerakan',
        'Pilih minimal 1 gerakan latihan untuk dimasukkan ke dalam split ini.'
      );
      return;
    }

    setIsSavingSplit(true);
    try {
      const created = await workoutService.createCustomSplit({
        title: newTitle.trim(),
        subtitle:
          newSubtitle.trim() || `${selectedExercises.length} Target Movements`,
        tag: newTag,
        estMinutes: newDuration,
        defaultExercises: selectedExercises,
      });

      setCustomSplits((prev) => [created, ...prev]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowCreateModal(false);
    } catch {
      Alert.alert('Gagal Menyimpan', 'Silakan coba lagi.');
    } finally {
      setIsSavingSplit(false);
    }
  };

  const handleDeleteCustomSplit = (split: CustomSplitItem) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    Alert.alert(
      'Hapus Training Split?',
      `Yakin ingin menghapus "${split.title}" dari daftar kamu?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            await workoutService.deleteCustomSplit(split.id);
            setCustomSplits((prev) => prev.filter((s) => s.id !== split.id));
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {/* 1. Cohesive Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Workout</Text>
          <Text style={styles.headerSubtitle}>TRAINING LOG & ROUTINES</Text>
        </View>

        <View style={styles.headerPill}>
          <Ionicons name="checkmark-done" size={13} color="#BE3144" />
          <Text style={styles.headerPillText}>
            {recentSessions.length} Logged
          </Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + (activeSession ? 136 : 96) },
        ]}>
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
              <LinearGradient
                colors={['#E63950', '#BE3144']}
                style={styles.actionIconBoxPrimary}>
                <Ionicons name="add" size={20} color="#FFFFFF" />
              </LinearGradient>
              <Text style={styles.actionCardTitle}>New Session</Text>
              <Text style={styles.actionCardSub}>
                Select movements & log sets
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={browseExerciseList}
              style={styles.actionCard}>
              <View style={styles.actionIconBoxSecondary}>
                <Ionicons name="barbell-outline" size={18} color="#E4E4E7" />
              </View>
              <Text style={styles.actionCardTitle}>Exercise Library</Text>
              <Text style={styles.actionCardSub}>
                {allExercises.length > 0
                  ? `${allExercises.length} movements indexed`
                  : 'Browse by muscle & gear'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4. Custom Training Splits */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabelNoMargin}>TRAINING SPLITS</Text>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleOpenCreateModal}
              style={styles.addSplitButton}>
              <Ionicons name="add" size={14} color="#FFFFFF" />
              <Text style={styles.addSplitButtonText}>Add Split</Text>
            </TouchableOpacity>
          </View>

          {isInitialLoading && customSplits.length === 0 ? (
            <SkeletonCard height={116}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Skeleton width={74} height={20} borderRadius={6} />
                <Skeleton width={48} height={14} />
              </View>
              <Skeleton width="58%" height={18} style={{ marginTop: 12 }} />
              <Skeleton width="76%" height={13} style={{ marginTop: 6 }} />
            </SkeletonCard>
          ) : customSplits.length === 0 ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleOpenCreateModal}
              style={styles.emptyLogCard}>
              <Text style={styles.emptyLogTitle}>No training splits yet</Text>
              <Text style={styles.emptyLogSub}>
                {'Tap "+ Add Split" above to build your own custom workout routine.'}
              </Text>
            </TouchableOpacity>
          ) : (
          <View style={styles.splitList}>
            {customSplits.map((split) => (
              <TouchableOpacity
                key={split.id}
                activeOpacity={0.85}
                onPress={() => handleStartPreset(split)}
                style={styles.splitCard}>
                <LinearGradient
                  colors={[
                    'rgba(190, 49, 68, 0.1)',
                    'rgba(190, 49, 68, 0.01)',
                    'transparent',
                  ]}
                  locations={[0, 0.45, 1]}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0.1, y: 0.9 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
                <View style={styles.splitTopRow}>
                  <View style={styles.splitTopLeftRow}>
                    <View
                      style={[
                        styles.splitTagBadge,
                        split.isCustom ? styles.splitTagBadgeCustom : null,
                      ]}>
                      <Text
                        style={[
                          styles.splitTagText,
                          split.isCustom ? styles.splitTagTextCustom : null,
                        ]}>
                        {split.tag}
                      </Text>
                    </View>
                    {split.isCustom && (
                      <TouchableOpacity
                        onPress={() => handleDeleteCustomSplit(split)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={styles.deleteSplitBtn}>
                        <Ionicons
                          name="trash-outline"
                          size={13}
                          color="#71717A"
                        />
                      </TouchableOpacity>
                    )}
                  </View>

                  <View style={styles.splitDurationRow}>
                    <Ionicons name="time-outline" size={12} color="#71717A" />
                    <Text style={styles.splitDurationText}>
                      {split.estMinutes}
                    </Text>
                  </View>
                </View>

                <View style={styles.splitMainRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.splitTitle}>{split.title}</Text>
                    <Text style={styles.splitSubtitle}>{split.subtitle}</Text>
                  </View>
                  <LinearGradient
                    colors={['#E63950', '#BE3144']}
                    style={styles.splitPlayButton}>
                    <Ionicons name="play" size={13} color="#FFFFFF" />
                  </LinearGradient>
                </View>

                <View style={styles.splitChipsRow}>
                  {split.defaultExercises.map((ex, i) => (
                    <View key={i} style={styles.splitExercisePill}>
                      <Text style={styles.splitExercisePillText}>{ex}</Text>
                    </View>
                  ))}
                </View>
              </TouchableOpacity>
            ))}
          </View>
          )}
        </View>

        {/* 5. Recent Logged Sessions from Database */}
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
              {recentSessions.slice(0, 5).map((sess, idx) => {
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
                  <View key={sess.id || idx} style={styles.logRowCard}>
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
      </ScrollView>

      {/* Modal: Create Custom Training Split */}
      <Modal
        visible={showCreateModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCreateModal(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}>
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalKicker}>CUSTOM ROUTINE</Text>
                <Text style={styles.modalTitle}>New Training Split</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowCreateModal(false)}
                style={styles.modalCloseBtn}>
                <Ionicons name="close" size={18} color="#A1A1AA" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalBody}>
              {/* 1. Split Name */}
              <Text style={styles.inputLabel}>SPLIT NAME</Text>
              <TextInput
                value={newTitle}
                onChangeText={setNewTitle}
                placeholder="e.g. Arm Blaster, Upper Hypertrophy..."
                placeholderTextColor="#52525B"
                style={styles.modalInput}
                selectionColor="#BE3144"
              />

              {/* 2. Target / Subtitle */}
              <Text style={styles.inputLabel}>TARGET FOCUS (OPTIONAL)</Text>
              <TextInput
                value={newSubtitle}
                onChangeText={setNewSubtitle}
                placeholder="e.g. Chest, Side Delts & Triceps"
                placeholderTextColor="#52525B"
                style={styles.modalInput}
                selectionColor="#BE3144"
              />

              {/* 3. Category Tag */}
              <Text style={styles.inputLabel}>SPLIT CATEGORY</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pillsRow}>
                {TAG_OPTIONS.map((t) => {
                  const active = newTag === t;
                  return (
                    <TouchableOpacity
                      key={t}
                      onPress={() => setNewTag(t)}
                      style={[
                        styles.optionPill,
                        active ? styles.optionPillActive : null,
                      ]}>
                      <Text
                        style={[
                          styles.optionPillText,
                          active ? styles.optionPillTextActive : null,
                        ]}>
                        {t}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* 4. Estimated Duration */}
              <Text style={styles.inputLabel}>ESTIMATED DURATION</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pillsRow}>
                {DURATION_OPTIONS.map((d) => {
                  const active = newDuration === d;
                  return (
                    <TouchableOpacity
                      key={d}
                      onPress={() => setNewDuration(d)}
                      style={[
                        styles.optionPill,
                        active ? styles.optionPillActive : null,
                      ]}>
                      <Text
                        style={[
                          styles.optionPillText,
                          active ? styles.optionPillTextActive : null,
                        ]}>
                        {d}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* 5. Exercise Selection */}
              <View style={styles.exercisePickHeader}>
                <Text style={styles.inputLabelNoMargin}>
                  EXERCISES ({selectedExercises.length} SELECTED)
                </Text>
              </View>

              {selectedExercises.length > 0 && (
                <View style={styles.selectedExercisesWrap}>
                  {selectedExercises.map((ex) => (
                    <TouchableOpacity
                      key={ex}
                      onPress={() => togglePickExercise(ex)}
                      style={styles.selectedExerciseChip}>
                      <Text style={styles.selectedExerciseChipText}>{ex}</Text>
                      <Ionicons name="close-circle" size={14} color="#FFFFFF" />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <View style={styles.searchExerciseRow}>
                <Ionicons name="search-outline" size={16} color="#71717A" />
                <TextInput
                  value={exerciseSearch}
                  onChangeText={setExerciseSearch}
                  placeholder="Cari gerakan dari database atau ketik baru..."
                  placeholderTextColor="#52525B"
                  style={styles.searchExerciseInput}
                  selectionColor="#BE3144"
                  onSubmitEditing={handleAddCustomTypedExercise}
                />
                {exerciseSearch.trim().length > 0 && (
                  <TouchableOpacity
                    onPress={handleAddCustomTypedExercise}
                    style={styles.addCustomExBtn}>
                    <Text style={styles.addCustomExBtnText}>+ Add</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.exerciseCatalogBox}>
                {filteredModalExercises.map((name) => {
                  const isPicked = selectedExercises.includes(name);
                  return (
                    <TouchableOpacity
                      key={name}
                      activeOpacity={0.75}
                      onPress={() => togglePickExercise(name)}
                      style={[
                        styles.exercisePickRow,
                        isPicked ? styles.exercisePickRowActive : null,
                      ]}>
                      <Text
                        style={[
                          styles.exercisePickName,
                          isPicked ? styles.exercisePickNameActive : null,
                        ]}>
                        {name}
                      </Text>
                      <Ionicons
                        name={
                          isPicked ? 'checkmark-circle' : 'add-circle-outline'
                        }
                        size={18}
                        color={isPicked ? '#BE3144' : '#52525B'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Save Button */}
            <View style={styles.modalFooter}>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={isSavingSplit}
                onPress={handleSaveCustomSplit}
                style={styles.saveSplitButton}>
                <LinearGradient
                  colors={['#E63950', '#BE3144']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.saveSplitGradient}>
                  <Ionicons name="checkmark-circle" size={17} color="#FFFFFF" />
                  <Text style={styles.saveSplitText}>
                    {isSavingSplit ? 'Saving...' : 'Save Training Split'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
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
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#18181A',
    backgroundColor: '#000000',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 2,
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
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#16161A',
  },
  calendarCellActive: {
    backgroundColor: '#141418',
    borderColor: '#2E2E36',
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
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'transparent',
    marginTop: 5,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#BE3144',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  addSplitButtonText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  actionCard: {
    flex: 1,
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
  actionIconBoxPrimary: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: '#BE3144',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  actionIconBoxSecondary: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: '#141418',
    borderWidth: 1,
    borderColor: '#25252B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  actionCardTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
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
    overflow: 'hidden',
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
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
  splitPlayButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: '#BE3144',
    alignItems: 'center',
    justifyContent: 'center',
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
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#18181C',
    borderRadius: 14,
    borderCurve: 'continuous',
    padding: 18,
    alignItems: 'center',
  },
  emptyLogTitle: {
    color: '#A1A1AA',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyLogSub: {
    color: '#52525B',
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  logList: {
    gap: 8,
  },
  logRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#18181C',
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 13,
    paddingVertical: 11,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#0A0A0D',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: '#222228',
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#18181D',
  },
  modalKicker: {
    color: '#BE3144',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#141418',
    borderWidth: 1,
    borderColor: '#25252C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 20,
  },
  inputLabel: {
    color: '#A1A1AA',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 12,
  },
  inputLabelNoMargin: {
    color: '#A1A1AA',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  modalInput: {
    backgroundColor: '#121216',
    borderWidth: 1,
    borderColor: '#24242B',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  pillsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  optionPill: {
    backgroundColor: '#121216',
    borderWidth: 1,
    borderColor: '#24242B',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  optionPillActive: {
    backgroundColor: 'rgba(190, 49, 68, 0.16)',
    borderColor: '#BE3144',
  },
  optionPillText: {
    color: '#8E8E93',
    fontSize: 11,
    fontWeight: '800',
  },
  optionPillTextActive: {
    color: '#FFFFFF',
  },
  exercisePickHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 8,
  },
  selectedExercisesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  selectedExerciseChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#BE3144',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  selectedExerciseChipText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  searchExerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121216',
    borderWidth: 1,
    borderColor: '#24242B',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
    marginBottom: 10,
  },
  searchExerciseInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    paddingVertical: 0,
  },
  addCustomExBtn: {
    backgroundColor: '#BE3144',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },
  addCustomExBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  exerciseCatalogBox: {
    backgroundColor: '#0E0E12',
    borderWidth: 1,
    borderColor: '#1E1E24',
    borderRadius: 14,
    maxHeight: 210,
    overflow: 'hidden',
  },
  exercisePickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#18181D',
  },
  exercisePickRowActive: {
    backgroundColor: 'rgba(190, 49, 68, 0.08)',
  },
  exercisePickName: {
    color: '#D4D4D8',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    paddingRight: 8,
  },
  exercisePickNameActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modalFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#18181D',
  },
  saveSplitButton: {
    height: 50,
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveSplitGradient: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveSplitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
