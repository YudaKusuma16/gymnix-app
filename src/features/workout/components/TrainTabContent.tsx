import { useState } from 'react';
import { Dimensions, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { GRADIENTS } from '@/constants/gradients';
import { FONTS } from '@/constants/typography';
import { CalendarDayItem, CURRENT_WEEK_INDEX } from '@/features/workout/hooks/useWorkoutHub';
import type { LocalWorkoutSessionRow } from '@/features/workout/services/workoutService';

interface TrainTabContentProps {
  weeks: CalendarDayItem[][];
  currentWeekPage: number;
  selectedCalendarDay: number;
  onSelectDay: (dayIndex: number, weekIndex: number) => void;
  onChangeWeekPage: (pageIndex: number) => void;
  activeSession: LocalWorkoutSessionRow | null;
  onResumeSession: () => void;
  onStartNewWorkout: () => void;
  onBrowseExercises: () => void;
  isInitialLoading: boolean;
  hasAnyHistory: boolean;
  filteredSessions: any[];
  onOpenSessionDetail: (session: any) => void;
}

export function TrainTabContent({
  weeks,
  currentWeekPage,
  selectedCalendarDay,
  onSelectDay,
  onChangeWeekPage,
  activeSession,
  onResumeSession,
  onStartNewWorkout,
  onBrowseExercises,
  isInitialLoading,
  hasAnyHistory,
  filteredSessions,
  onOpenSessionDetail,
}: TrainTabContentProps) {
  const [calendarWidth, setCalendarWidth] = useState(
    () => Dimensions.get('window').width - 40
  );

  return (
    <>
      {/* Swipeable Weekly Calendar Strip */}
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
            const page = Math.round(e.nativeEvent.contentOffset.x / calendarWidth);
            onChangeWeekPage(page);
          }}
          renderItem={({ item: weekDays, index: weekIdx }) => (
            <View style={[styles.calendarStrip, { width: calendarWidth }]}>
              {weekDays.map((cal, idx) => {
                const isActive = weekIdx === currentWeekPage && selectedCalendarDay === idx;
                return (
                  <TouchableOpacity
                    key={cal.isoDate}
                    activeOpacity={0.75}
                    onPress={() => onSelectDay(idx, weekIdx)}
                    style={[styles.calendarCell, isActive ? styles.calendarCellActive : null]}>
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
                      style={[styles.calendarDot, cal.hasWorkout ? styles.calendarDotActive : null]}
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
        <TouchableOpacity activeOpacity={0.85} onPress={onResumeSession} style={styles.activeBanner}>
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

      {/* Primary Actions Grid */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionLabel}>SESSION ACTIONS</Text>

        <View style={styles.actionGrid}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onStartNewWorkout}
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
            onPress={onBrowseExercises}
            style={styles.actionCard}>
            <Ionicons name="albums-outline" size={21} color="#E4E4E7" />
            <View style={styles.actionTextCol}>
              <Text style={styles.actionCardTitle}>Exercise Library</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#52525B" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Workout History for Selected Date */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionLabelNoMargin}>HISTORY</Text>
        </View>

        {isInitialLoading && !hasAnyHistory ? (
          <View style={styles.skeletonStack}>
            {['52%', '46%'].map((titleWidth, i) => (
              <SkeletonCard key={i} height={68}>
                <View style={styles.skeletonRow}>
                  <View style={styles.skeletonTextCol}>
                    <Skeleton width={titleWidth as `${number}%`} height={15} />
                    <Skeleton width="32%" height={12} />
                  </View>
                  <Skeleton width={64} height={24} borderRadius={8} />
                </View>
              </SkeletonCard>
            ))}
          </View>
        ) : filteredSessions.length === 0 ? (
          <View style={styles.emptyLogCard}>
            <Text style={styles.emptyLogTitle}>No workouts</Text>
            <Text style={styles.emptyLogSub}>
              Swipe or tap another date with a red dot to view sessions.
            </Text>
          </View>
        ) : (
          <View style={styles.logList}>
            {filteredSessions.map((sess, idx, arr) => {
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
                  onPress={() => onOpenSessionDetail(sess)}
                  style={[styles.logRowCard, !isLast && styles.listRowDivider]}>
                  <View style={styles.flexOne}>
                    <Text style={styles.logTitle} numberOfLines={1}>
                      {sess.title || 'Workout Session'}
                    </Text>
                    <Text style={styles.logMeta}>{durationMin} min</Text>
                  </View>

                  <View style={styles.logVolumeRow}>
                    <View style={styles.logVolumeCol}>
                      <Text style={styles.logVolumeValue}>{volumeKg.toLocaleString()}</Text>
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
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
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
  skeletonStack: {
    gap: 10,
  },
  skeletonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  skeletonTextCol: {
    gap: 6,
    flex: 1,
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
  listRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1E1E24',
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
});
