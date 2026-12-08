import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Body, { type ExtendedBodyPart } from 'react-native-body-highlighter';
import { FONTS } from '@/constants/typography';
import {
  EditableLogGroup,
  formatDurationVerbose,
  formatSessionDetailDate,
  SessionLogGroup,
} from '@/features/workout/utils/workoutHistoryHelpers';

interface SessionDetailModalProps {
  session: any | null;
  groups: SessionLogGroup[];
  muscleBreakdown: {
    items: { name: string; pct: number }[];
    bodyData: ExtendedBodyPart[];
  };
  exerciseImageMap: Record<string, string | null>;
  isEditing: boolean;
  editTitle: string;
  editGroups: EditableLogGroup[];
  isSavingEdit: boolean;
  onChangeEditTitle: (value: string) => void;
  onUpdateEditSet: (
    groupIndex: number,
    setIndex: number,
    patch: Partial<{ weightKg: string; reps: string; completed: boolean }>
  ) => void;
  onOpenMenu: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onClose: () => void;
}

export function SessionDetailModal({
  session,
  groups,
  muscleBreakdown,
  exerciseImageMap,
  isEditing,
  editTitle,
  editGroups,
  isSavingEdit,
  onChangeEditTitle,
  onUpdateEditSet,
  onOpenMenu,
  onCancelEdit,
  onSaveEdit,
  onClose,
}: SessionDetailModalProps) {
  const completedSets =
    groups.length > 0
      ? groups.reduce((sum, g) => sum + g.sets.filter((s) => s.completed).length, 0)
      : Number(session?.completed_sets_count) || 0;

  const totalReps = groups.reduce(
    (sum, g) => sum + g.sets.filter((s) => s.completed).reduce((rSum, s) => rSum + s.reps, 0),
    0
  );

  return (
    <Modal visible={session !== null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.flexOne}>
              {isEditing ? (
                <TextInput
                  value={editTitle}
                  onChangeText={onChangeEditTitle}
                  placeholder="Workout title"
                  placeholderTextColor="#52525B"
                  style={styles.modalEditTitleInput}
                  selectionColor="#BE3144"
                />
              ) : (
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {session?.title || 'Workout Session'}
                </Text>
              )}
              <Text style={styles.modalSubtitle}>
                {formatSessionDetailDate(session?.completed_at || session?.started_at)}
              </Text>
            </View>

            {!isEditing && (
              <TouchableOpacity
                onPress={onOpenMenu}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.modalCloseBtn}>
                <Ionicons name="ellipsis-horizontal" size={18} color="#A1A1AA" />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.modalCloseBtn}>
              <Ionicons name="close" size={18} color="#A1A1AA" />
            </TouchableOpacity>
          </View>

          <View style={styles.modalMetricsContainer}>
            <View style={styles.modalMetricsRow}>
              <View style={styles.modalMetricCol}>
                <Text style={styles.modalMetricLabel}>TIME</Text>
                <Text style={styles.modalMetricValue}>
                  {formatDurationVerbose(Number(session?.duration_seconds) || 0)}
                </Text>
              </View>
              <View style={styles.modalMetricCol}>
                <Text style={styles.modalMetricLabel}>EXERCISES</Text>
                <Text style={styles.modalMetricValue}>{groups.length}</Text>
              </View>
              <View style={styles.modalMetricCol}>
                <Text style={styles.modalMetricLabel}>VOLUME</Text>
                <Text style={styles.modalMetricValue}>
                  {(Number(session?.total_volume_kg) || 0).toLocaleString()} kg
                </Text>
              </View>
            </View>

            <View style={styles.modalMetricsRow}>
              <View style={styles.modalMetricCol}>
                <Text style={styles.modalMetricLabel}>SETS</Text>
                <Text style={styles.modalMetricValue}>{completedSets}</Text>
              </View>
              <View style={styles.modalMetricCol}>
                <Text style={styles.modalMetricLabel}>REPS</Text>
                <Text style={styles.modalMetricValue}>{totalReps}</Text>
              </View>
              <View style={styles.modalMetricCol} />
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            style={styles.modalBody}
            contentContainerStyle={styles.modalBodyContent}>
            {groups.length === 0 ? (
              <View style={styles.modalEmptyBox}>
                <Ionicons name="barbell-outline" size={22} color="#52525B" />
                <Text style={styles.modalEmptyTitle}>No detailed sets logged</Text>
                <Text style={styles.modalEmptySub}>
                  {session?.notes ||
                    'Check off sets (✓) with KG & REPS during a workout to see per-set history here.'}
                </Text>
              </View>
            ) : (
              <>
                {muscleBreakdown.items.length > 0 && (
                  <View style={styles.modalMuscleCard}>
                    <View style={styles.flexOne}>
                      <Text style={styles.modalMuscleHeading}>Muscles Worked</Text>
                      <View style={styles.modalMuscleRows}>
                        {muscleBreakdown.items.map((item) => (
                          <View key={item.name} style={styles.modalMuscleRow}>
                            <Text style={styles.modalMuscleName}>{item.name}</Text>
                            <Text style={styles.modalMusclePct}>{item.pct}%</Text>
                          </View>
                        ))}
                      </View>
                    </View>

                    <View style={styles.modalBodyVizRow}>
                      {(['front', 'back'] as const).map((side) => (
                        <Body
                          key={side}
                          data={muscleBreakdown.bodyData}
                          side={side}
                          gender="male"
                          scale={0.38}
                          colors={['rgba(190, 49, 68, 0.45)', '#BE3144']}
                          defaultFill="#22222A"
                          defaultStroke="#33333D"
                          border="none"
                        />
                      ))}
                    </View>
                  </View>
                )}

                {groups.map((group, gIdx) => {
                  const thumbUrl = exerciseImageMap[group.exerciseName.toLowerCase()] ?? null;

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
                        <Text style={[styles.modalSetHeaderText, styles.colSet]}>SET</Text>
                        <Text style={[styles.modalSetHeaderText, styles.flexOne]}>WEIGHT</Text>
                        <Text style={[styles.modalSetHeaderText, styles.flexOne]}>REPS</Text>
                        <Text style={[styles.modalSetHeaderText, styles.colStatusHeader]}>
                          STATUS
                        </Text>
                      </View>

                      {isEditing
                        ? (editGroups[gIdx]?.sets || []).map((s, sIdx) => (
                            <View key={s.setNumber} style={styles.modalSetRow}>
                              <Text style={[styles.modalSetCell, styles.colSet, styles.mutedText]}>
                                {s.setNumber}
                              </Text>
                              <View style={styles.editInputWrap}>
                                <TextInput
                                  value={s.weightKg}
                                  onChangeText={(val) =>
                                    onUpdateEditSet(gIdx, sIdx, { weightKg: val })
                                  }
                                  keyboardType="numeric"
                                  style={styles.modalEditSetInput}
                                  selectionColor="#BE3144"
                                />
                              </View>
                              <View style={styles.editInputWrap}>
                                <TextInput
                                  value={s.reps}
                                  onChangeText={(val) => onUpdateEditSet(gIdx, sIdx, { reps: val })}
                                  keyboardType="numeric"
                                  style={styles.modalEditSetInput}
                                  selectionColor="#BE3144"
                                />
                              </View>
                              <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={() =>
                                  onUpdateEditSet(gIdx, sIdx, { completed: !s.completed })
                                }
                                style={styles.colStatusCell}>
                                <Ionicons
                                  name={s.completed ? 'checkmark-circle' : 'ellipse-outline'}
                                  size={18}
                                  color={s.completed ? '#10B981' : '#52525B'}
                                />
                              </TouchableOpacity>
                            </View>
                          ))
                        : group.sets.map((s) => (
                            <View key={s.setNumber} style={styles.modalSetRow}>
                              <Text style={[styles.modalSetCell, styles.colSet, styles.mutedText]}>
                                {s.setNumber}
                              </Text>
                              <Text style={[styles.modalSetCell, styles.flexOne]}>
                                {s.weightKg} kg
                              </Text>
                              <Text style={[styles.modalSetCell, styles.flexOne]}>
                                {s.reps} reps
                              </Text>
                              <View style={styles.colStatusCell}>
                                <Ionicons
                                  name={s.completed ? 'checkmark-circle' : 'ellipse-outline'}
                                  size={15}
                                  color={s.completed ? '#10B981' : '#52525B'}
                                />
                              </View>
                            </View>
                          ))}
                    </View>
                  );
                })}
              </>
            )}
          </ScrollView>

          {isEditing && (
            <View style={styles.modalEditActionsRow}>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={onCancelEdit}
                style={styles.modalEditCancelBtn}>
                <Text style={styles.modalEditCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={onSaveEdit}
                disabled={isSavingEdit}
                style={styles.modalEditSaveBtn}>
                <Text style={styles.modalEditSaveText}>
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  colSet: {
    width: 42,
  },
  colStatusHeader: {
    width: 52,
    textAlign: 'right',
  },
  colStatusCell: {
    width: 52,
    alignItems: 'flex-end',
  },
  mutedText: {
    color: '#A1A1AA',
  },
  editInputWrap: {
    flex: 1,
    paddingRight: 8,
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
  modalBodyContent: {
    gap: 12,
    paddingBottom: 12,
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
