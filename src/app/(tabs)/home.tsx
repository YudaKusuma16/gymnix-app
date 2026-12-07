import { HomeDashboardData, homeService, VolumeDay } from '@/features/home/services/homeService';
import { computeProfileInitials, profileService } from '@/features/profile/services/profileService';
import { supabase } from '@/lib/supabase';
import * as Haptics from '@/utils/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { FONTS } from '@/constants/typography';
import { GRADIENTS } from '@/constants/gradients';
import { useHasActiveWorkout } from '@/features/workout/components/ActiveWorkoutFloatingBar';

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const hasActiveWorkout = useHasActiveWorkout();
  const [activeDayIdx, setActiveDayIdx] = useState<number>((new Date().getDay() + 6) % 7);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<HomeDashboardData>(() => ({
    athleteName: profileService.getCachedAthleteName(),
    avatarUrl: profileService.getCachedAvatarUrl(),
    initials: profileService.getCachedInitials(),
    activeSession: null,
    hasCustomSplit: false,
    todayWorkoutTitle: '',
    todayWorkoutDuration: '',
    todayExercises: [],
    lastSession: null,
    weeklyVolume: [
      { day: 'Mon', value: '0', numeric: 0, heightPercent: 16 },
      { day: 'Tue', value: '0', numeric: 0, heightPercent: 16 },
      { day: 'Wed', value: '0', numeric: 0, heightPercent: 16 },
      { day: 'Thu', value: '0', numeric: 0, heightPercent: 16 },
      { day: 'Fri', value: '0', numeric: 0, heightPercent: 16 },
      { day: 'Sat', value: '0', numeric: 0, heightPercent: 16 },
      { day: 'Sun', value: '0', numeric: 0, heightPercent: 16 },
    ],
    totalWeeklyVolumeKg: 0,
    totalWeeklySets: 0,
    activeDaysCount: 0,
  }));

  // Immediate zero-latency local session retrieval to populate connected user's name on first frame
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        const meta = session.user.user_metadata;
        const rawName =
          meta?.display_name ||
          meta?.full_name ||
          meta?.name ||
          session.user.email?.split('@')[0];

        if (rawName) {
          const firstName = rawName.trim().split(' ')[0];
          const initials = computeProfileInitials(rawName);
          const avatar = meta?.avatar_url || meta?.picture || null;
          profileService.setCachedProfile(rawName, avatar);
          setDashboard((prev) => ({
            ...prev,
            athleteName: prev.athleteName || firstName,
            initials:
              prev.initials && prev.initials !== 'GX' && prev.initials !== 'U'
                ? prev.initials
                : initials,
            avatarUrl: prev.avatarUrl || avatar,
          }));
        }
      } else {
        profileService.clearCachedProfile();
        setDashboard((prev) => ({
          ...prev,
          athleteName: '',
          avatarUrl: null,
          initials: 'U',
        }));
      }
    });
  }, []);

  const loadData = useCallback(async () => {
    try {
      const data = await homeService.getDashboardData();
      setDashboard(data);
    } catch (e) {
      console.warn('[HomeScreen] Could not load dashboard data:', e);
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleStartWorkout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!dashboard.hasCustomSplit) {
      router.push('/(tabs)/workout');
      return;
    }
    router.push({
      pathname: '/workout-active',
      params: {
        title: dashboard.todayWorkoutTitle || 'Workout Session',
        exercises: JSON.stringify(dashboard.todayExercises),
      },
    });
  };

  const handleProfilePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile');
  };

  const handleSelectDay = (index: number) => {
    Haptics.selectionAsync();
    setActiveDayIdx(index);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + (hasActiveWorkout ? 156 : 84) },
        ]}>
        {/* 1. Header: Greeting & Profile Avatar */}
        <View style={styles.headerRow}>
          <View style={styles.greetingCol}>
            <Text style={styles.greetingTitle}>
              {dashboard.athleteName ? `Hello, ${dashboard.athleteName}` : 'Welcome Back'}
            </Text>
            <Text style={styles.greetingSubtitle}>Ready for your workout?</Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleProfilePress}
            style={styles.avatarButton}
            accessibilityRole="button"
            accessibilityLabel="View profile">
            {dashboard.avatarUrl && failedAvatarUrl !== dashboard.avatarUrl ? (
              <Image
                source={{ uri: dashboard.avatarUrl }}
                style={styles.avatarImage}
                contentFit="cover"
                onError={() => setFailedAvatarUrl(dashboard.avatarUrl)}
              />
            ) : (
              <LinearGradient
                colors={[...GRADIENTS.neutralAvatar]}
                style={[styles.avatarImage, styles.avatarFallback]}>
                <Text style={styles.avatarInitials}>
                  {dashboard.initials || (dashboard.athleteName ? dashboard.athleteName.slice(0, 2).toUpperCase() : 'U')}
                </Text>
              </LinearGradient>
            )}
          </TouchableOpacity>
        </View>

        {/* 2. Section: Today's Workout (Dynamic from Database) */}
        {isInitialLoading ? (
          <View style={{ gap: 18 }}>
            <View style={styles.sectionContainer}>
              <Skeleton width="42%" height={18} style={{ marginBottom: 12 }} />
              <SkeletonCard height={190}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Skeleton width="48%" height={18} />
                  <Skeleton width="20%" height={14} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                  <Skeleton width={110} height={30} borderRadius={8} />
                  <Skeleton width={96} height={30} borderRadius={8} />
                  <Skeleton width={104} height={30} borderRadius={8} />
                </View>
                <Skeleton width="100%" height={44} borderRadius={12} style={{ marginTop: 20 }} />
              </SkeletonCard>
            </View>

            <View style={styles.sectionContainer}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
                <Skeleton width="38%" height={18} />
                <Skeleton width="32%" height={24} borderRadius={12} />
              </View>
              <SkeletonCard height={210}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Skeleton width="28%" height={16} />
                  <Skeleton width="34%" height={28} />
                </View>
                <Skeleton width="100%" height={120} borderRadius={12} style={{ marginTop: 18 }} />
              </SkeletonCard>
            </View>

            <View style={styles.sectionContainer}>
              <Skeleton width="36%" height={18} style={{ marginBottom: 12 }} />
              <SkeletonCard height={92}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ gap: 8, flex: 1 }}>
                    <Skeleton width="54%" height={16} />
                    <Skeleton width="40%" height={13} />
                  </View>
                  <Skeleton width={68} height={28} borderRadius={8} />
                </View>
              </SkeletonCard>
            </View>
          </View>
        ) : (
          <>
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>{"Today's Workout"}</Text>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                Haptics.selectionAsync();
                router.push('/(tabs)/workout');
              }}>
              <Text style={styles.recentSeeAllText}>View all</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            activeOpacity={0.94}
            onPress={handleStartWorkout}
            style={styles.workoutCard}
            accessibilityRole="button"
            accessibilityLabel={
              dashboard.hasCustomSplit ? 'Start workout' : 'Go to Workout tab'
            }>
            {/* Base Dark Crimson Backdrop */}
            <LinearGradient
              colors={[...GRADIENTS.heroBackdrop]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />

            {/* Right-aligned Athlete Editorial Image */}
            <Image
              source={require('@/assets/images/hero-workout-athlete.jpg')}
              style={styles.workoutHeroImage}
              contentFit="cover"
              contentPosition="right center"
            />

            {/* Smooth Left-to-Right Scrim so left typography stays crisp */}
            <LinearGradient
              colors={[...GRADIENTS.heroScrim]}
              locations={[0, 0.52, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />

            {/* Left Editorial Content Stack */}
            <View style={styles.workoutHeroContent}>
              <View style={styles.workoutKickerRow}>
                <Ionicons name="barbell-outline" size={13} color="#E63950" />
                <Text style={styles.workoutKickerText}>
                  {dashboard.hasCustomSplit ? 'ACTIVE ROUTINE' : 'TRAINING SETUP'}
                </Text>
              </View>

              <Text style={styles.workoutTitle} numberOfLines={2}>
                {dashboard.hasCustomSplit
                  ? dashboard.todayWorkoutTitle
                  : 'Build Your Routine'}
              </Text>

              <View style={styles.workoutMetaRow}>
                <Ionicons name="time-outline" size={13} color="#D4D4D8" />
                <Text style={styles.workoutDurationText} numberOfLines={1}>
                  {dashboard.hasCustomSplit
                    ? `${dashboard.todayWorkoutDuration || '45 min'} • ${dashboard.todayExercises.length} exercises`
                    : 'Create a routine in Workout'}
                </Text>
              </View>

              {/* Pill-shaped Dark CTA Button with Circular White Play Icon */}
              <View style={styles.startWorkoutPill}>
                <Text style={styles.startWorkoutText}>
                  {dashboard.hasCustomSplit ? 'Start Workout' : 'Create Routine'}
                </Text>
                <View style={styles.startPlayCircle}>
                  <Ionicons
                    name={dashboard.hasCustomSplit ? 'play' : 'arrow-forward'}
                    size={11}
                    color="#0A0A0D"
                  />
                </View>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* 3. Section: Weekly Volume (Dynamic from Database) */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Weekly Volume</Text>

            {/* Weekly Goal Pill (Target Frekuensi) */}
            <View style={styles.goalPill}>
              <Ionicons name="flame" size={12} color="#BE3144" />
              <Text style={styles.goalPillText}>
                <Text style={styles.goalPillNumber}>{dashboard.activeDaysCount} / 4</Text> Sessions Done
              </Text>
            </View>
          </View>

          <View style={styles.chartCard}>
            {/* Stats Header */}
            <View style={styles.statsHeader}>
              <View style={styles.statLabelRow}>
                <Ionicons name="barbell-outline" size={15} color="#BE3144" />
                <Text style={styles.statLabel}>Volume</Text>
              </View>

              <View style={styles.statValuesRow}>
                <View style={styles.statCol}>
                  <Text style={styles.statNumber}>
                    {dashboard.totalWeeklyVolumeKg.toLocaleString()}
                  </Text>
                  <Text style={styles.statSubText}>Total kg</Text>
                </View>

                <View style={styles.statDivider} />

                <View style={styles.statCol}>
                  <Text style={styles.statNumber}>{dashboard.totalWeeklySets}</Text>
                  <Text style={styles.statSubText}>Sets</Text>
                </View>
              </View>
            </View>

            {/* Bar Chart Area with Proportional Capsules */}
            <View style={styles.chartArea}>
              <View style={styles.barsContainer}>
                {dashboard.weeklyVolume.map((item: VolumeDay, idx: number) => {
                  const isActive = activeDayIdx === idx;
                  return (
                    <TouchableOpacity
                      key={item.day}
                      activeOpacity={0.8}
                      onPress={() => handleSelectDay(idx)}
                      style={styles.barColumn}>
                      {/* Floating Tooltip Slot */}
                      <View style={styles.tooltipSlot}>
                        {isActive && (
                          <View style={styles.tooltipPill}>
                            <Text style={styles.tooltipText}>
                              {item.numeric.toLocaleString()}
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Bar Track & Rounded Capsule */}
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barCapsule,
                            { height: `${item.heightPercent}%` },
                            isActive
                              ? styles.barCapsuleActive
                              : styles.barCapsuleInactive,
                          ]}
                        />
                      </View>

                      {/* Day Label */}
                      <Text
                        style={[
                          styles.barDayLabel,
                          isActive && styles.barDayLabelActive,
                        ]}>
                        {item.day}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        </View>

        {/* 4. Section: Recent Session */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Recent Session</Text>
            {dashboard.lastSession && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(tabs)/workout');
                }}>
                <Text style={styles.recentSeeAllText}>View All</Text>
              </TouchableOpacity>
            )}
          </View>

          {dashboard.lastSession ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                Haptics.selectionAsync();
                router.push('/(tabs)/workout');
              }}
              style={styles.recentCard}>
              <View style={styles.recentLeft}>
                <View style={styles.recentIconBox}>
                  <Ionicons name="checkmark-done" size={16} color="#BE3144" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recentTitle} numberOfLines={1}>
                    {dashboard.lastSession.title}
                  </Text>
                  <Text style={styles.recentMeta}>
                    {(() => {
                      const d = new Date(dashboard.lastSession.startedAt);
                      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                      return Number.isNaN(d.getTime())
                        ? ''
                        : `${months[d.getMonth()]} ${d.getDate()}`;
                    })()}{' '}
                    • {dashboard.lastSession.durationMinutes} min
                  </Text>
                </View>
              </View>

              <View style={styles.recentRight}>
                <Text style={styles.recentVolumeValue}>
                  {dashboard.lastSession.totalVolumeKg.toLocaleString()} kg
                </Text>
                <Ionicons name="chevron-forward" size={14} color="#71717A" />
              </View>
            </TouchableOpacity>
          ) : (
            <View style={styles.recentEmptyCard}>
              <View style={styles.recentEmptyTop}>
                <View style={styles.recentEmptyIconBox}>
                  <Ionicons name="barbell-outline" size={16} color="#71717A" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recentEmptyTitle}>Belum ada sesi selesai</Text>
                  <Text style={styles.recentEmptySub}>
                    Selesaikan latihan pertamamu untuk melihat ringkasan progres di sini.
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/exercise-list');
                }}
                style={styles.recentEmptyBtn}>
                <Ionicons name="compass-outline" size={14} color="#FFFFFF" />
                <Text style={styles.recentEmptyBtnText}>Exercise Library</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  greetingCol: {
    flex: 1,
  },
  greetingTitle: {
    fontFamily: FONTS.extrabold,
    color: '#FFFFFF',
    fontSize: 22,
    letterSpacing: -0.4,
  },
  greetingSubtitle: {
    fontFamily: FONTS.medium,
    color: '#8E8E93',
    fontSize: 13,
    marginTop: 2,
  },
  avatarButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#262626',
    overflow: 'hidden',
    backgroundColor: '#161616',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    backgroundColor: '#1E1E24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
  activeWorkoutBanner: {
    backgroundColor: 'rgba(190, 49, 68, 0.08)',
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.28)',
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  activeBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  pulsingDotWrapper: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(190, 49, 68, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulsingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#BE3144',
  },
  activeBannerTextCol: {
    flex: 1,
  },
  activeBannerTitle: {
    color: '#BE3144',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  activeBannerSplit: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 1,
  },
  activeBannerMeta: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  resumePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#BE3144',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  resumePillText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  sectionContainer: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontSize: 16,
    letterSpacing: -0.2,
  },
  goalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(190, 49, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 8.5,
    paddingVertical: 3.5,
  },
  goalPillText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  goalPillNumber: {
    color: '#BE3144',
    fontWeight: '800',
  },
  workoutCard: {
    backgroundColor: '#14080B',
    borderRadius: 24,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.32)',
    minHeight: 192,
    paddingHorizontal: 18,
    paddingVertical: 18,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'space-between',
  },
  workoutHeroImage: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '68%',
    height: '100%',
  },
  workoutHeroContent: {
    zIndex: 2,
    maxWidth: '66%',
    justifyContent: 'space-between',
    gap: 10,
  },
  workoutKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  workoutKickerText: {
    fontFamily: FONTS.bold,
    color: '#F4A2AD',
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  workoutTitle: {
    fontFamily: FONTS.extrabold,
    color: '#FFFFFF',
    fontSize: 23,
    lineHeight: 27,
    letterSpacing: -0.5,
  },
  workoutMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  workoutDurationText: {
    fontFamily: FONTS.medium,
    color: '#D4D4D8',
    fontSize: 12,
  },
  startWorkoutPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#09090C',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  startWorkoutText: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontSize: 13,
    letterSpacing: 0.1,
  },
  startPlayCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartCard: {
    backgroundColor: '#000000',
    borderRadius: 24,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#1E1E24',
    padding: 16,
  },
  statsHeader: {
    marginBottom: 12,
  },
  statLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  statLabel: {
    color: '#8E8E93',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  statValuesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  statCol: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  statNumber: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  statSubText: {
    color: '#8E8E93',
    fontSize: 11,
    fontWeight: '600',
  },
  statDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#262626',
  },
  chartArea: {
    marginTop: 4,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 130,
    paddingTop: 24,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  tooltipSlot: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  tooltipPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  tooltipText: {
    color: '#000000',
    fontSize: 9,
    fontWeight: '900',
  },
  barTrack: {
    width: 22,
    height: 80,
    borderRadius: 11,
    backgroundColor: '#1E1E24',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barCapsule: {
    width: '100%',
    borderRadius: 11,
  },
  barCapsuleActive: {
    backgroundColor: '#BE3144',
  },
  barCapsuleInactive: {
    backgroundColor: '#2C2C34',
  },
  barDayLabel: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 6,
  },
  barDayLabelActive: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  recentSeeAllText: {
    color: '#BE3144',
    fontSize: 12,
    fontWeight: '700',
  },
  recentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0A0A0D',
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#1E1E24',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  recentLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    paddingRight: 8,
  },
  recentIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(190, 49, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentTitle: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontSize: 14,
    letterSpacing: -0.2,
  },
  recentMeta: {
    fontFamily: FONTS.medium,
    color: '#8E8E93',
    fontSize: 12,
    marginTop: 2,
  },
  recentRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentVolumeValue: {
    fontFamily: FONTS.extrabold,
    color: '#E4E4E7',
    fontSize: 13,
  },
  recentEmptyCard: {
    backgroundColor: '#0A0A0D',
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#1E1E24',
    padding: 16,
    gap: 14,
  },
  recentEmptyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  recentEmptyIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#141418',
    borderWidth: 1,
    borderColor: '#222228',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentEmptyTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  recentEmptySub: {
    color: '#8E8E93',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  recentEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#16161B',
    borderWidth: 1,
    borderColor: '#27272F',
    borderRadius: 12,
    paddingVertical: 10,
  },
  recentEmptyBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
