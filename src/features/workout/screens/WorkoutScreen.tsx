import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ActionSheetModal } from '@/components/ui/ActionSheetModal';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import * as Haptics from '@/utils/haptics';
import { toLocalDateKey, useWorkoutHub } from '@/features/workout/hooks/useWorkoutHub';
import { useWorkoutTabData } from '@/features/workout/hooks/useWorkoutTabData';
import { CustomSplitItem, workoutService } from '@/features/workout/services/workoutService';
import {
  computeSessionMuscleBreakdown,
  EditableLogGroup,
  groupSessionSets,
  SessionLogGroup,
} from '@/features/workout/utils/workoutHistoryHelpers';
import { RoutineTabContent } from '@/features/workout/components/RoutineTabContent';
import { SessionDetailModal } from '@/features/workout/components/SessionDetailModal';
import { TrainTabContent } from '@/features/workout/components/TrainTabContent';
import { WorkoutHeader, WorkoutTab } from '@/features/workout/components/WorkoutHeader';

export function WorkoutScreen() {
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

  const {
    activeSession,
    recentSessions,
    customRoutines,
    isInitialLoading,
    exerciseImageMap,
    exerciseByNameMap,
    updateHistorySession,
    deleteHistorySession,
    deleteRoutine,
  } = useWorkoutTabData(syncCalendarWithHistory);

  const [activeTab, setActiveTab] = useState<WorkoutTab>('train');
  const [menuRoutine, setMenuRoutine] = useState<CustomSplitItem | null>(null);
  const [routineToDelete, setRoutineToDelete] = useState<CustomSplitItem | null>(null);

  const [selectedLogSession, setSelectedLogSession] = useState<any | null>(null);
  const [selectedLogGroups, setSelectedLogGroups] = useState<SessionLogGroup[]>([]);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [historyToDelete, setHistoryToDelete] = useState<any | null>(null);

  const [isEditingLog, setIsEditingLog] = useState(false);
  const [editLogTitle, setEditLogTitle] = useState('');
  const [editLogGroups, setEditLogGroups] = useState<EditableLogGroup[]>([]);
  const [isSavingLogEdit, setIsSavingLogEdit] = useState(false);

  const selectedIsoDate = selectedCalendarItem?.isoDate;
  const filteredRecentSessions = useMemo(
    () =>
      recentSessions.filter(
        (sess) =>
          selectedIsoDate &&
          sess?.started_at &&
          toLocalDateKey(sess.started_at) === selectedIsoDate
      ),
    [recentSessions, selectedIsoDate]
  );

  const sessionMuscleBreakdown = useMemo(
    () => computeSessionMuscleBreakdown(selectedLogGroups, exerciseByNameMap),
    [selectedLogGroups, exerciseByNameMap]
  );

  const handleOpenLogDetail = useCallback(
    (sess: any) => {
      Haptics.selectionAsync();
      const rawSets = sess?.id ? workoutService.getSessionSets(sess.id) : [];
      setSelectedLogGroups(groupSessionSets(rawSets, sess?.title, customRoutines));
      setIsEditingLog(false);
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

  const handleUpdateEditSet = (
    groupIndex: number,
    setIndex: number,
    patch: Partial<{ weightKg: string; reps: string; completed: boolean }>
  ) => {
    setEditLogGroups((prev) =>
      prev.map((grp, i) =>
        i === groupIndex
          ? {
              ...grp,
              sets: grp.sets.map((st, j) => (j === setIndex ? { ...st, ...patch } : st)),
            }
          : grp
      )
    );
  };

  const handleSaveLogEdit = async () => {
    if (!selectedLogSession || isSavingLogEdit) return;
    setIsSavingLogEdit(true);
    try {
      const normalizedGroups: SessionLogGroup[] = editLogGroups.map((g) => ({
        exerciseName: g.exerciseName,
        sets: g.sets.map((s) => ({
          setNumber: s.setNumber,
          weightKg: parseFloat(s.weightKg) || 0,
          reps: parseInt(s.reps, 10) || 0,
          completed: s.completed,
        })),
      }));

      const { updatedTitle, totalVolumeKg, completedSetsCount } = await updateHistorySession(
        selectedLogSession.id,
        editLogTitle,
        normalizedGroups
      );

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
    await deleteHistorySession(target.id);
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
        ...(savedExercises.length > 0 ? { exercises: JSON.stringify(savedExercises) } : {}),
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

  const confirmDeleteRoutine = async () => {
    if (!routineToDelete) return;
    const target = routineToDelete;
    setRoutineToDelete(null);
    await deleteRoutine(target.id);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <WorkoutHeader activeTab={activeTab} onChangeTab={setActiveTab} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + (activeSession ? 136 : 96) },
        ]}>
        {activeTab === 'train' ? (
          <TrainTabContent
            weeks={weeks}
            currentWeekPage={currentWeekPage}
            selectedCalendarDay={selectedCalendarDay}
            onSelectDay={selectDay}
            onChangeWeekPage={changeWeekPage}
            activeSession={activeSession}
            onResumeSession={handleResumeSession}
            onStartNewWorkout={startNewWorkout}
            onBrowseExercises={browseExerciseList}
            isInitialLoading={isInitialLoading}
            hasAnyHistory={recentSessions.length > 0}
            filteredSessions={filteredRecentSessions}
            onOpenSessionDetail={handleOpenLogDetail}
          />
        ) : (
          <RoutineTabContent
            routines={customRoutines}
            isInitialLoading={isInitialLoading}
            onAddRoutine={() => {
              Haptics.selectionAsync();
              router.push('/add-routine');
            }}
            onStartRoutine={handleStartPreset}
            onOpenRoutineMenu={setMenuRoutine}
          />
        )}
      </ScrollView>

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
              if (menuRoutine) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                setRoutineToDelete(menuRoutine);
              }
            },
          },
        ]}
      />

      <ConfirmModal
        visible={routineToDelete !== null}
        title="Delete Routine?"
        message={`Are you sure you want to remove "${routineToDelete?.title || ''}" from your routines?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        icon="trash-outline"
        backgroundColor="#000000"
        onConfirm={confirmDeleteRoutine}
        onCancel={() => setRoutineToDelete(null)}
      />

      <SessionDetailModal
        session={selectedLogSession}
        groups={selectedLogGroups}
        muscleBreakdown={sessionMuscleBreakdown}
        exerciseImageMap={exerciseImageMap}
        isEditing={isEditingLog}
        editTitle={editLogTitle}
        editGroups={editLogGroups}
        isSavingEdit={isSavingLogEdit}
        onChangeEditTitle={setEditLogTitle}
        onUpdateEditSet={handleUpdateEditSet}
        onOpenMenu={() => {
          Haptics.selectionAsync();
          setHistoryMenuOpen(true);
        }}
        onCancelEdit={() => setIsEditingLog(false)}
        onSaveEdit={handleSaveLogEdit}
        onClose={() => {
          setIsEditingLog(false);
          setSelectedLogSession(null);
        }}
      />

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

      <ConfirmModal
        visible={historyToDelete !== null}
        title="Delete Workout History?"
        message={`Are you sure you want to remove "${historyToDelete?.title || 'Workout Session'}" from your workout history?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
});
