import { exerciseService } from '@/features/exercises/services/exerciseService';
import {
  WorkoutRoutineExercise,
  workoutService,
} from '@/features/workout/services/workoutService';
import * as Haptics from '@/utils/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

export default function AddRoutineScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    routineId?: string;
    title?: string;
    exercises?: string;
  }>();

  const editingRoutineId = typeof params.routineId === 'string' ? params.routineId : undefined;
  const isEditMode = Boolean(editingRoutineId);

  const [routineTitle, setRoutineTitle] = useState(() =>
    typeof params.title === 'string' ? params.title : ''
  );
  const [selectedExercises, setSelectedExercises] = useState<WorkoutRoutineExercise[]>(() => {
    if (typeof params.exercises !== 'string') return [];
    try {
      const parsed = JSON.parse(params.exercises);
      if (!Array.isArray(parsed)) return [];
      const cached = exerciseService.getCachedSync();
      const byName = new Map(cached.map((ex) => [ex.name.toLowerCase(), ex]));
      return parsed
        .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
        .map((name) => {
          const match = byName.get(name.toLowerCase());
          return {
            id: match?.id,
            name,
            imageUrl: match?.images?.[0] ?? match?.gif_url ?? null,
          };
        });
    } catch {
      return [];
    }
  });
  const [isSaving, setIsSaving] = useState(false);

  // Enrich initial exercises with thumbnails if exercise cache wasn't warm yet
  useEffect(() => {
    if (!isEditMode) return;

    let cancelled = false;
    exerciseService
      .getAll()
      .then((all) => {
        if (cancelled || !all.length) return;
        const byName = new Map(all.map((ex) => [ex.name.toLowerCase(), ex]));
        setSelectedExercises((prev) =>
          prev.map((item) => {
            if (item.imageUrl) return item;
            const match = byName.get(item.name.toLowerCase());
            return match
              ? {
                  id: item.id || match.id,
                  name: item.name,
                  imageUrl: match.images?.[0] ?? match.gif_url ?? null,
                }
              : item;
          })
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isEditMode]);

  // Pick up exercises selected from /exercise-list?mode=routine when returning
  useFocusEffect(
    useCallback(() => {
      const incoming = workoutService.consumePendingRoutineExercises();
      if (incoming && incoming.length > 0) {
        setSelectedExercises((prev) => {
          const existingKeys = new Set(
            prev.map((item) => item.id || item.name.toLowerCase())
          );
          const merged = [...prev];
          for (const item of incoming) {
            const key = item.id || item.name.toLowerCase();
            if (!existingKeys.has(key)) {
              existingKeys.add(key);
              merged.push(item);
            }
          }
          return merged;
        });
      }
    }, [])
  );

  const handleOpenExercisePicker = () => {
    Haptics.selectionAsync();
    router.push('/exercise-list?mode=routine');
  };

  const handleRemoveExercise = (indexToRemove: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedExercises((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSaveRoutine = async () => {
    const trimmedTitle = routineTitle.trim();
    if (!trimmedTitle) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Alert.alert('Routine Title Diperlukan', 'Masukkan nama routine terlebih dahulu.');
      return;
    }

    if (selectedExercises.length === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Alert.alert('Belum Ada Exercise', 'Pilih minimal 1 exercise menggunakan tombol Add Exercise.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        title: trimmedTitle,
        defaultExercises: selectedExercises.map((e) => e.name),
        exerciseIds: selectedExercises
          .map((e) => e.id)
          .filter((id): id is string => Boolean(id)),
      };

      if (editingRoutineId) {
        await workoutService.updateCustomSplit({
          id: editingRoutineId,
          ...payload,
        });
      } else {
        await workoutService.createCustomSplit(payload);
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e) {
      console.error('[AddRoutine] Save error:', e);
      Alert.alert('Gagal Menyimpan', 'Terjadi kesalahan saat menyimpan routine.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {/* Clean Header (no top/bottom divider lines) */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            Haptics.selectionAsync();
            router.back();
          }}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.closeBtn}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>
          {isEditMode ? 'Edit Routine' : 'Create Routine'}
        </Text>

        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flexOne}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: insets.bottom + 100 },
          ]}>
          {/* Routine Title Input (minimalist, no box wrapper) */}
          <View style={styles.inputSection}>
            <Text style={styles.inputLabel}>ROUTINE TITLE</Text>
            <TextInput
              value={routineTitle}
              onChangeText={setRoutineTitle}
              placeholder="Enter routine title"
              placeholderTextColor="#52525B"
              style={styles.textInput}
              selectionColor="#BE3144"
              returnKeyType="done"
            />
          </View>

          {/* Selected Exercises List or Empty State (above Add Exercise button) */}
          {selectedExercises.length > 0 ? (
            <View style={styles.selectedSection}>
              <Text style={styles.inputLabel}>
                EXERCISES ({selectedExercises.length})
              </Text>
              <View style={styles.selectedList}>
                {selectedExercises.map((ex, idx) => (
                  <View
                    key={`${ex.id || ex.name}-${idx}`}
                    style={[
                      styles.selectedRow,
                      idx < selectedExercises.length - 1 && styles.selectedRowDivider,
                    ]}>
                    <View style={styles.selectedThumbBox}>
                      {ex.imageUrl ? (
                        <Image
                          source={{ uri: ex.imageUrl }}
                          style={styles.selectedThumbImage}
                          contentFit="cover"
                          autoplay={false}
                        />
                      ) : (
                        <Ionicons name="barbell-outline" size={20} color="#BE3144" />
                      )}
                    </View>
                    <Text style={styles.selectedName} numberOfLines={1}>
                      {ex.name}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleRemoveExercise(idx)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      activeOpacity={0.7}>
                      <Ionicons name="close-circle" size={19} color="#71717A" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.emptyExercisesState}>
              <Text style={styles.emptyExercisesTitle}>No exercises added yet</Text>
              <Text style={styles.emptyExercisesSub}>
                Your routine is empty. Tap Add Exercise below to pick movements.
              </Text>
            </View>
          )}

          {/* Centered Full-Width Add Exercise Button */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleOpenExercisePicker}
            style={styles.addExerciseBtn}>
            <Ionicons name="add" size={18} color="#BE3144" />
            <Text style={styles.addExerciseBtnText}>Add Exercise</Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Bottom Save Routine CTA (no top border line) */}
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}>
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={handleSaveRoutine}
            disabled={isSaving}
            style={[
              styles.saveBtn,
              (!routineTitle.trim() || selectedExercises.length === 0) && styles.saveBtnDimmed,
            ]}>
            {isSaving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.saveBtnText}>Save Routine</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSpacer: {
    width: 36,
  },
  scrollBody: {
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  inputSection: {
    marginBottom: 24,
  },
  inputLabel: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  textInput: {
    paddingHorizontal: 0,
    paddingVertical: 8,
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  emptyExercisesState: {
    paddingVertical: 20,
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyExercisesTitle: {
    color: '#D4D4D8',
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyExercisesSub: {
    color: '#71717A',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 5,
    lineHeight: 17,
    maxWidth: 260,
  },
  selectedSection: {
    marginBottom: 18,
  },
  selectedList: {
    backgroundColor: '#0A0A0C',
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  selectedRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1C1C22',
  },
  selectedThumbBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: '#222226',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  selectedThumbImage: {
    width: '100%',
    height: '100%',
  },
  selectedName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  addExerciseBtn: {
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
  },
  addExerciseBtnText: {
    color: '#F4F4F5',
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    paddingHorizontal: 18,
    paddingTop: 10,
    backgroundColor: '#000000',
  },
  saveBtn: {
    width: '100%',
    height: 52,
    backgroundColor: '#BE3144',
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnDimmed: {
    opacity: 0.65,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
