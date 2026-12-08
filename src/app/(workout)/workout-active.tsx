import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ActionSheetModal } from '@/components/ui/ActionSheetModal';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  WheelPickerModal,
  WheelPickerOption,
} from '@/components/ui/WheelPickerModal';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import { useActiveWorkout } from '@/features/workout/hooks/useActiveWorkout';
import { formatElapsedSeconds, formatRestSeconds } from '@/utils/formatters';
import * as Haptics from '@/utils/haptics';

const REST_WHEEL_OPTIONS: WheelPickerOption<number | null>[] = [
  { label: 'Off', value: null },
  ...Array.from({ length: 60 }, (_, idx) => {
    const totalSeconds = (idx + 1) * 5;
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    const label = mins === 0 ? `${secs}s` : `${mins}min ${secs}s`;
    return { label, value: totalSeconds };
  }),
];

export default function WorkoutActiveScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // ViewModel hook
  const {
    workoutTitle,
    currentExerciseName,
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
    getExerciseSets,
    nextExercises,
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
  } = useActiveWorkout();

  // Independent minimize/maximize state per exercise (all expanded by default)
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [selectedSetMenu, setSelectedSetMenu] = useState<{
    exerciseKey: string;
    exerciseName: string;
    setIndex: number;
    setNumber: number;
  } | null>(null);
  const [restPickerTarget, setRestPickerTarget] = useState<{
    exerciseKey: string;
    exerciseName: string;
  } | null>(null);
  const [exerciseImageMap, setExerciseImageMap] = useState<
    Record<string, string | null>
  >(() => {
    const map: Record<string, string | null> = {};
    for (const ex of exerciseService.getCachedSync()) {
      map[ex.name.toLowerCase()] = ex.images?.[0] ?? ex.gif_url ?? null;
    }
    return map;
  });

  useEffect(() => {
    if (Object.keys(exerciseImageMap).length > 0) return;
    let cancelled = false;
    exerciseService
      .getAll()
      .then((list) => {
        if (cancelled || !list.length) return;
        const nextMap: Record<string, string | null> = {};
        for (const ex of list) {
          nextMap[ex.name.toLowerCase()] = ex.images?.[0] ?? ex.gif_url ?? null;
        }
        setExerciseImageMap(nextMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Run once on mount if exercise cache wasn't warm yet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const formatShortRest = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    if (mins === 0) return `${secs}s`;
    if (secs === 0) return `${mins}min`;
    return `${mins}min ${secs}s`;
  };

  const openRestPicker = (exerciseKey: string, exerciseName: string) => {
    Haptics.selectionAsync();
    setRestPickerTarget({ exerciseKey, exerciseName });
  };

  const toggleExerciseCollapse = (key: string) => {
    Haptics.selectionAsync();
    setCollapsedMap((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const allExercises = [
    { key: 'primary', name: currentExerciseName },
    ...nextExercises.map((item) => ({ key: item.name, name: item.name })),
  ];

  // Live volume & set count strictly from checked (completed) sets of active exercises
  const { totalCompletedVolume, totalCompletedSets } = allExercises.reduce(
    (acc, ex) => {
      const exSets = getExerciseSets(ex.key);
      for (const s of exSets) {
        if (s.completed) {
          acc.totalCompletedSets += 1;
          acc.totalCompletedVolume +=
            (parseFloat(s.weight) || 0) * (parseInt(s.reps, 10) || 0);
        }
      }
      return acc;
    },
    { totalCompletedVolume: 0, totalCompletedSets: 0 }
  );

  const formattedVolume = Number.isInteger(totalCompletedVolume)
    ? totalCompletedVolume.toLocaleString()
    : Number(totalCompletedVolume.toFixed(1)).toLocaleString();

  const isMealOrNoteItem = (name: string) =>
    /\b(nasi|ayam|daging|sapi|ikan|telur|tahu|tempe|susu|whey|oat|oatmeal|pisang|alpukat|kentang|ubi|roti|buah|sayur|makan|sarapan|cemilan|snack|lunch|dinner|breakfast|minum|kalori|protein|karbo)\b/i.test(
      name
    );

  const isNutritionPlan =
    /\b(nutrition|meal|bulking\s*meal|cutting\s*meal)\b/i.test(workoutTitle) ||
    (allExercises.length > 0 &&
      allExercises.every((ex) => isMealOrNoteItem(ex.name)));

  // Render a clean Note card for nutrition/meal items without KG & REPS
  const renderMealNoteCard = (exerciseKey: string, noteText: string) => {
    const currentSets = getExerciseSets(exerciseKey);
    const firstItem = currentSets[0] || {
      setNumber: 1,
      prev: '-',
      weight: '',
      reps: '',
      completed: false,
    };

    return (
      <View className="mt-2.5 mb-3 px-4 py-3.5 rounded-xl border border-[#1F1F24] bg-[#0A0A0C]">
        <Text className="text-[#71717A] text-[10px] font-extrabold tracking-wider uppercase mb-1">
          NUTRITION NOTE
        </Text>
        <Text className="text-[#E4E4E7] text-xs leading-5 mb-3">
          {noteText}
        </Text>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => toggleSetComplete(exerciseKey, 0)}
          className={`px-3 py-2 rounded-lg border flex-row items-center justify-between ${
            firstItem.completed
              ? 'bg-[#0D2118] border-[#10B981]/50'
              : 'bg-[#121216] border-[#27272A]'
          }`}>
          <Text
            className={`text-xs font-bold ${
              firstItem.completed ? 'text-[#10B981]' : 'text-[#A1A1AA]'
            }`}>
            {firstItem.completed ? 'Selesai dikonsumsi' : 'Tandai selesai'}
          </Text>
          <Ionicons
            name={firstItem.completed ? 'checkmark-circle' : 'ellipse-outline'}
            size={16}
            color={firstItem.completed ? '#10B981' : '#71717A'}
          />
        </TouchableOpacity>
      </View>
    );
  };

  const activeRestKey =
    activeRestExerciseKey && (exerciseRestRemaining[activeRestExerciseKey] ?? 0) > 0
      ? activeRestExerciseKey
      : (Object.keys(exerciseRestRemaining).find(
          (k) => (exerciseRestRemaining[k] ?? 0) > 0
        ) ?? null);
  const activeRestSeconds = activeRestKey
    ? (exerciseRestRemaining[activeRestKey] ?? 0)
    : 0;

  const SCREEN_HEIGHT = Dimensions.get('window').height;
  const [translateY] = useState(() => new Animated.Value(SCREEN_HEIGHT));
  const isDismissing = useRef(false);

  // Smooth slide-up on enter
  useEffect(() => {
    Animated.timing(translateY, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [translateY]);

  // Smooth slide-down on dismiss / arrow down
  const handleDismiss = useCallback(() => {
    if (isDismissing.current) return;
    isDismissing.current = true;
    Haptics.selectionAsync();

    Animated.timing(translateY, {
      toValue: SCREEN_HEIGHT,
      duration: 250,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      router.back();
    });
  }, [SCREEN_HEIGHT, translateY, router]);

  // Hardware back button support on Android
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleDismiss();
      return true;
    });
    return () => sub.remove();
  }, [handleDismiss]);

  // Render a precise, un-hovered workout log table for any exercise
  const renderExerciseLogTable = (exerciseKey: string, exerciseName: string) => {
    const currentSets = getExerciseSets(exerciseKey);

    return (
      <View className="bg-[#0A0A0A] border border-[#1F1F1F] rounded-xl overflow-hidden mb-4">
        {/* Table Header */}
        <View className="flex-row items-center bg-[#121212] px-3 py-2.5 border-b border-[#1F1F1F]">
          <Text className="w-9 text-center text-[#71717A] text-[10px] font-bold tracking-wider">
            SET
          </Text>
          <Text className="flex-1 text-center text-[#71717A] text-[10px] font-bold tracking-wider">
            PREV
          </Text>
          <View className="flex-row items-center gap-3">
            <Text className="w-12 text-center text-[#71717A] text-[10px] font-bold tracking-wider">
              KG
            </Text>
            <Text className="w-12 text-center text-[#71717A] text-[10px] font-bold tracking-wider">
              REPS
            </Text>
            <Text className="w-9 text-center text-[#71717A] text-[10px] font-bold tracking-wider">
              LOG
            </Text>
          </View>
        </View>

        {/* Table Rows */}
        {currentSets.map((item, index) => {
          const canLogSet =
            (parseFloat(item.weight) || 0) > 0 &&
            (parseInt(item.reps, 10) || 0) > 0;

          return (
          <View
            key={item.setNumber}
            className="flex-row items-center px-3 py-2 bg-[#0A0A0A]">
            {/* Set number (tap to open slide-up Remove Set menu) */}
            <View className="w-9 items-center justify-center">
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setSelectedSetMenu({
                    exerciseKey,
                    exerciseName,
                    setIndex: index,
                    setNumber: item.setNumber,
                  });
                }}
                activeOpacity={0.7}
                style={{ width: 36, height: 36 }}
                className="rounded-xl bg-black border border-[#27272A] items-center justify-center">
                <Text className="text-center text-[13px] font-bold text-[#D4D4D8]">
                  {item.setNumber}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Previous reference */}
            <Text className="flex-1 text-center text-[13px] font-medium text-[#A1A1AA]">
              {item.prev}
            </Text>

            <View className="flex-row items-center gap-3">
              {/* Weight Input */}
              <View className="w-12 items-center justify-center">
                <TextInput
                  value={item.weight}
                  onChangeText={(val) => updateSetWeight(exerciseKey, index, val)}
                  placeholder="0"
                  placeholderTextColor="#52525B"
                  keyboardType="numeric"
                  textAlignVertical="center"
                  style={{
                    height: 36,
                    width: 48,
                    padding: 0,
                    paddingVertical: 0,
                    paddingHorizontal: 0,
                    textAlign: 'center',
                    textAlignVertical: 'center',
                    fontSize: 13,
                    fontWeight: '700',
                    color: '#FFFFFF',
                    backgroundColor: '#000000',
                  }}
                  className="rounded-xl bg-black border border-[#27272A]"
                />
              </View>

              {/* Reps Input */}
              <View className="w-12 items-center justify-center">
                <TextInput
                  value={item.reps}
                  onChangeText={(val) => updateSetReps(exerciseKey, index, val)}
                  placeholder="0"
                  placeholderTextColor="#52525B"
                  keyboardType="numeric"
                  textAlignVertical="center"
                  style={{
                    height: 36,
                    width: 48,
                    padding: 0,
                    paddingVertical: 0,
                    paddingHorizontal: 0,
                    textAlign: 'center',
                    textAlignVertical: 'center',
                    fontSize: 13,
                    fontWeight: '700',
                    color: '#FFFFFF',
                    backgroundColor: '#000000',
                  }}
                  className="rounded-xl bg-black border border-[#27272A]"
                />
              </View>

              {/* Log Button */}
              <View className="w-9 items-center justify-center">
                <TouchableOpacity
                  onPress={() => toggleSetComplete(exerciseKey, index)}
                  disabled={!canLogSet && !item.completed}
                  activeOpacity={0.7}
                  style={{ width: 36, height: 36 }}
                  className={`rounded-xl items-center justify-center border ${
                    item.completed
                      ? 'bg-[#BE3144] border-[#BE3144]'
                      : canLogSet
                      ? 'bg-[#121212] border-[#27272A]'
                      : 'bg-[#121212] border-[#27272A] opacity-45'
                  }`}>
                  <Ionicons
                    name="checkmark"
                    size={16}
                    color={item.completed ? '#FFFFFF' : '#71717A'}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </View>
          );
        })}

        {/* Add Set Button */}
        <TouchableOpacity
          onPress={() => addNewSet(exerciseKey)}
          activeOpacity={0.7}
          className="flex-row items-center justify-center py-2.5 bg-black border-t border-[#1F1F1F]">
          <Ionicons name="add" size={16} color="#BE3144" />
          <Text className="text-[#BE3144] text-xs font-bold ml-1">Add Set</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <Animated.View
        style={{
          flex: 1,
          backgroundColor: '#000000',
          transform: [{ translateY }],
        }}>
        <SafeAreaView edges={['top']} className="flex-1 bg-black">
          {/* Floating Rest Timer Complete Notification Banner */}
          {restFinishedNotification && (
            <View
              style={{
                position: 'absolute',
                top: insets.top + 8,
                left: 16,
                right: 16,
                zIndex: 50,
              }}
              className="bg-[#141418] border border-[#BE3144]/60 rounded-2xl px-4 py-3 flex-row items-center gap-3 shadow-2xl">
              <View className="w-9 h-9 rounded-xl bg-[#BE3144]/20 items-center justify-center">
                <Ionicons name="notifications" size={18} color="#BE3144" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-sm font-extrabold">
                  Rest Time Complete!
                </Text>
                <Text className="text-[#A1A1AA] text-xs mt-0.5" numberOfLines={1}>
                  Time for your next set • {restFinishedNotification.exerciseName}
                </Text>
              </View>
              <TouchableOpacity
                onPress={dismissRestNotification}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}>
                <Ionicons name="close" size={18} color="#71717A" />
              </TouchableOpacity>
            </View>
          )}

          {/* 1. Header */}
          <View className="flex-row items-center justify-between px-4 py-3 border-b border-[#1F1F1F] bg-black">
            <TouchableOpacity
              onPress={handleDismiss}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              className="w-9 h-9 items-center justify-center">
              <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
            </TouchableOpacity>

        <Text
          numberOfLines={1}
          className="text-white text-[17px] font-extrabold tracking-tight max-w-[200px] text-center">
          {workoutTitle}
        </Text>

        <View className="w-9" />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 28,
          }}
          className="flex-1">
        {/* 2. Top Metrics Row (no card wrapper, centered values, bottom divider) */}
        <View className="flex-row items-center justify-between pb-4 mb-5 border-b border-[#1F1F1F]">
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={toggleSessionPause}
            className="flex-1 items-center">
            <View className="flex-row items-center justify-center gap-1.5 mb-0.5">
              <Text className="text-[#71717A] text-[10px] font-extrabold tracking-wider uppercase text-center">
                TOTAL TIME
              </Text>
              {isSessionPaused ? (
                <View className="bg-amber-500/20 px-1 rounded">
                  <Text className="text-amber-400 text-[9px] font-bold">PAUSED</Text>
                </View>
              ) : null}
            </View>
            <Text
              className={`text-xl font-black font-mono text-center ${
                !isTimerStarted
                  ? 'text-[#71717A]'
                  : isSessionPaused
                  ? 'text-amber-400'
                  : 'text-white'
              }`}>
              {formatElapsedSeconds(elapsedSeconds)}
            </Text>
          </TouchableOpacity>

          {!isNutritionPlan && (
            <View className="flex-1 items-center">
              <Text className="text-[#71717A] text-[10px] font-extrabold tracking-wider uppercase text-center mb-0.5">
                VOLUME
              </Text>
              <Text className="text-white text-xl font-black font-mono text-center">
                {formattedVolume} kg
              </Text>
            </View>
          )}

          <View className="flex-1 items-center">
            <Text className="text-[#71717A] text-[10px] font-extrabold tracking-wider uppercase text-center mb-0.5">
              {isNutritionPlan ? 'MEALS DONE' : 'SETS'}
            </Text>
            <Text className="text-white text-xl font-black font-mono text-center">
              {isNutritionPlan
                ? `${allExercises.filter((ex) => getExerciseSets(ex.key)[0]?.completed).length}/${allExercises.length}`
                : totalCompletedSets}
            </Text>
          </View>
        </View>

        {/* 3. Unified Exercise List (same Exercise 1 model + independent minimize/maximize + per-exercise rest timer) */}
        {allExercises.map((exercise, index) => {
          const isExpanded = !collapsedMap[exercise.key];
          const configuredRest = exerciseRestDurations[exercise.key] ?? null;
          const remainingRest = exerciseRestRemaining[exercise.key] ?? 0;
          const isItemMeal = isNutritionPlan || isMealOrNoteItem(exercise.name);
          const imageUrl = isItemMeal
            ? null
            : (exerciseImageMap[exercise.name.toLowerCase()] ?? null);

          return (
            <View key={`${exercise.key}-${index}`} className="mb-4">
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => toggleExerciseCollapse(exercise.key)}
                className="flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="w-11 h-11 rounded-xl bg-[#141416] border border-[#222226] items-center justify-center overflow-hidden mr-3">
                    {imageUrl ? (
                      <Image
                        source={{ uri: imageUrl }}
                        style={{ width: '100%', height: '100%' }}
                        contentFit="cover"
                        autoplay={false}
                      />
                    ) : (
                      <Ionicons
                        name={isItemMeal ? 'restaurant-outline' : 'barbell-outline'}
                        size={20}
                        color="#BE3144"
                      />
                    )}
                  </View>
                  <Text
                    numberOfLines={2}
                    className="flex-1 text-white text-xl font-bold tracking-tight">
                    {exercise.name.split(/\s*[—–:]\s*/)[0]}
                  </Text>
                </View>
                <Ionicons
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color="#A1A1AA"
                />
              </TouchableOpacity>

              {/* Per-Exercise Stopwatch Rest Timer Button (hidden for meal/note items) */}
              {!isItemMeal && (
                <View className="flex-row items-center mt-2 mb-3">
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => openRestPicker(exercise.key, exercise.name)}
                    className={`flex-row items-center gap-1.5 px-3 py-1.5 rounded-xl border ${
                      remainingRest > 0
                        ? 'bg-[#BE3144]/15 border-[#BE3144]/50'
                        : configuredRest
                        ? 'bg-[#121216] border-[#27272A]'
                        : 'bg-[#0A0A0C] border-[#1F1F24]'
                    }`}>
                    <Ionicons
                      name="stopwatch-outline"
                      size={17}
                      color={
                        remainingRest > 0 || configuredRest ? '#BE3144' : '#A1A1AA'
                      }
                    />
                    <Text
                      className={`text-xs font-bold ${
                        remainingRest > 0
                          ? 'text-[#BE3144]'
                          : configuredRest
                          ? 'text-white'
                          : 'text-[#A1A1AA]'
                      }`}>
                      {configuredRest ? `: ${formatShortRest(configuredRest)}` : ': Off'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {isExpanded &&
                (isItemMeal
                  ? renderMealNoteCard(exercise.key, exercise.name)
                  : renderExerciseLogTable(exercise.key, exercise.name))}
            </View>
          );
        })}
      </ScrollView>

      {/* Dedicated Bottom Rest Timer Countdown Bar */}
      {activeRestKey && activeRestSeconds > 0 && (
        <View className="px-4 py-3 bg-[#111114] border-t border-[#222228] flex-row items-center gap-2.5">
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => adjustExerciseRest(activeRestKey, -10)}
            className="h-9 min-w-[54px] px-3 bg-[#1A1A20] border border-[#27272A] rounded-xl items-center justify-center">
            <Text className="text-white text-xs font-extrabold">-10</Text>
          </TouchableOpacity>

          <Text className="flex-1 text-white text-xl font-black font-mono text-center">
            {formatRestSeconds(activeRestSeconds)}
          </Text>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => adjustExerciseRest(activeRestKey, 10)}
            className="h-9 min-w-[54px] px-3 bg-[#1A1A20] border border-[#27272A] rounded-xl items-center justify-center">
            <Text className="text-white text-xs font-extrabold">+10</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => skipExerciseRest(activeRestKey)}
            className="h-9 px-5 bg-[#BE3144] rounded-xl items-center justify-center">
            <Text className="text-white text-xs font-extrabold">Skip</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Static Bottom Actions Bar */}
      <View
        style={{
          paddingBottom: Math.max(insets.bottom, 16),
        }}
        className="px-4 pt-3 bg-[#0A0A0C] border-t border-[#1F1F24] flex-row items-center gap-3">
        <TouchableOpacity
          onPress={handleCancelWorkout}
          activeOpacity={0.85}
          className="flex-1 h-12 items-center justify-center bg-[#BE3144] rounded-xl shadow-lg active:bg-[#A32837]">
          <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={toggleSessionPause}
          activeOpacity={0.75}
          className="flex-1 h-12 items-center justify-center bg-[#141416] border border-[#27272A] rounded-xl">
          <Ionicons
            name={isTimerStarted && !isSessionPaused ? 'pause' : 'play'}
            size={20}
            color="#FFFFFF"
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleFinishWorkout}
          activeOpacity={0.85}
          style={{ backgroundColor: '#10B981' }}
          className="flex-1 h-12 items-center justify-center rounded-xl shadow-lg">
          <Ionicons name="checkmark" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      </KeyboardAvoidingView>

      {/* Slide-Up Bottom Sheet for Set Actions (Remove Set) */}
      <ActionSheetModal
        visible={selectedSetMenu !== null}
        title={
          selectedSetMenu
            ? `${selectedSetMenu.exerciseName} • Set ${selectedSetMenu.setNumber}`
            : undefined
        }
        onClose={() => setSelectedSetMenu(null)}
        items={[
          {
            label: 'Remove Set',
            icon: 'close',
            destructive: true,
            onPress: () => {
              if (selectedSetMenu) {
                removeSet(selectedSetMenu.exerciseKey, selectedSetMenu.setIndex);
              }
            },
          },
        ]}
      />
      {/* Reusable Slide-Up Wheel Picker for Per-Exercise Rest Timer */}
      <WheelPickerModal
        visible={restPickerTarget !== null}
        title="Rest Timer"
        subtitle={restPickerTarget?.exerciseName}
        options={REST_WHEEL_OPTIONS}
        selectedValue={
          restPickerTarget
            ? (exerciseRestDurations[restPickerTarget.exerciseKey] ?? null)
            : null
        }
        onConfirm={(seconds) => {
          if (restPickerTarget) {
            setExerciseRestDuration(restPickerTarget.exerciseKey, seconds);
          }
        }}
        onClose={() => setRestPickerTarget(null)}
        confirmLabel="Done"
      />

      {/* Reusable Dark Confirmation Modals (Finish / Discard Workout) */}
      <ConfirmModal
        visible={activeConfirmModal === 'finish'}
        title="Workout Complete!"
        message={`Great job! You finished your workout in ${workoutSummary.minutes} minutes with ${workoutSummary.completedSetsCount} sets (${workoutSummary.totalVolumeKg.toLocaleString()} kg total volume).`}
        confirmLabel="Save & Exit"
        cancelLabel="Keep Training"
        icon={null}
        backgroundColor="#000000"
        onConfirm={confirmFinishWorkout}
        onCancel={closeConfirmModal}
      />

      <ConfirmModal
        visible={activeConfirmModal === 'empty_logs'}
        title="No Sets Logged Yet"
        message="Please check off at least one completed set before finishing your workout."
        confirmLabel="OK"
        cancelLabel={null}
        icon="alert-circle-outline"
        backgroundColor="#000000"
        onConfirm={closeConfirmModal}
        onCancel={closeConfirmModal}
      />

      <ConfirmModal
        visible={activeConfirmModal === 'discard'}
        title="Discard Workout?"
        message="Are you sure you want to stop? Current session progress and timer will be reset."
        confirmLabel="Discard Workout"
        cancelLabel="Keep Going"
        destructive
        icon="trash-outline"
        backgroundColor="#000000"
        onConfirm={confirmDiscardWorkout}
        onCancel={closeConfirmModal}
      />
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}
