import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { GRADIENTS } from '@/constants/gradients';
import type { CustomSplitItem } from '@/features/workout/services/workoutService';
import * as Haptics from '@/utils/haptics';

interface RoutineTabContentProps {
  routines: CustomSplitItem[];
  isInitialLoading: boolean;
  onAddRoutine: () => void;
  onStartRoutine: (routine: CustomSplitItem) => void;
  onOpenRoutineMenu: (routine: CustomSplitItem) => void;
}

export function RoutineTabContent({
  routines,
  isInitialLoading,
  onAddRoutine,
  onStartRoutine,
  onOpenRoutineMenu,
}: RoutineTabContentProps) {
  return (
    <View style={styles.sectionBlock}>
      <TouchableOpacity activeOpacity={0.85} onPress={onAddRoutine} style={styles.addSplitButton}>
        <Ionicons name="add" size={18} color="#BE3144" />
        <Text style={styles.addSplitButtonText}>Add Routine</Text>
      </TouchableOpacity>

      {isInitialLoading && routines.length === 0 ? (
        <SkeletonCard height={116}>
          <View style={styles.skeletonTopRow}>
            <Skeleton width={74} height={20} borderRadius={6} />
            <Skeleton width={48} height={14} />
          </View>
          <Skeleton width="58%" height={18} style={styles.skeletonTitle} />
          <Skeleton width="76%" height={13} style={styles.skeletonSubtitle} />
        </SkeletonCard>
      ) : routines.length === 0 ? (
        <TouchableOpacity activeOpacity={0.85} onPress={onAddRoutine} style={styles.emptyLogCard}>
          <Text style={styles.emptyLogTitle}>No routines yet</Text>
          <Text style={styles.emptyLogSub}>
            {'Tap "Add Routine" above to build your own custom workout routine.'}
          </Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.splitList}>
          {routines.map((routine) => {
            const visibleExercises = routine.defaultExercises.slice(0, 3);
            const extraCount = routine.defaultExercises.length - visibleExercises.length;

            return (
              <View key={routine.id} style={styles.splitCard}>
                <View style={styles.splitMainRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.splitTitle}>{routine.title}</Text>
                    <Text style={styles.splitSubtitle} numberOfLines={1}>
                      {routine.defaultExercises.length}{' '}
                      {routine.defaultExercises.length === 1 ? 'exercise' : 'exercises'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      onOpenRoutineMenu(routine);
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    activeOpacity={0.7}
                    style={styles.routineMenuBtn}>
                    <Ionicons name="ellipsis-horizontal" size={18} color="#A1A1AA" />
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
                        <Text style={styles.splitExercisePillText}>+{extraCount} more</Text>
                      </View>
                    )}
                  </View>
                )}

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => onStartRoutine(routine)}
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
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  sectionBlock: {
    marginBottom: 24,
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
  skeletonTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  skeletonTitle: {
    marginTop: 12,
  },
  skeletonSubtitle: {
    marginTop: 6,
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
});
