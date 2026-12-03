import React, { useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useProfile } from '@/features/profile/hooks/useProfile';
import { ProfileHeroCard } from '@/features/profile/components/ProfileHeroCard';
import { VitalsGrid } from '@/features/profile/components/VitalsGrid';
import { PersonalRecordsCard } from '@/features/profile/components/PersonalRecordsCard';
import { LifetimeStatsCard } from '@/features/profile/components/LifetimeStatsCard';
import { WorkoutHeatmapCard } from '@/features/profile/components/WorkoutHeatmapCard';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { useHasActiveWorkout } from '@/features/workout/components/ActiveWorkoutFloatingBar';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const hasActiveWorkout = useHasActiveWorkout();
  const {
    profile,
    loading,
    isAuthenticated,
    lifetimeMilestones,
    heatmapData,
    reloadProfile,
    navigateToSettings,
    navigateToEditProfile,
    navigateToHomeGym,
    navigateToSignIn,
    shareAthletePassport,
  } = useProfile();

  useFocusEffect(
    useCallback(() => {
      reloadProfile();
    }, [reloadProfile])
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {/* 1. Cohesive Header (Matches Home & Workout Design System) */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Profile</Text>

        <TouchableOpacity
          onPress={navigateToSettings}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel="Open Settings">
          <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* 2. Scrollable Body */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + (hasActiveWorkout ? 156 : 88) },
        ]}>
        {loading ? (
          <View style={{ gap: 14 }}>
            <SkeletonCard height={140}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Skeleton width={64} height={64} borderRadius={32} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Skeleton width="55%" height={18} />
                  <Skeleton width="38%" height={13} />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                <Skeleton width="48%" height={36} borderRadius={10} />
                <Skeleton width="48%" height={36} borderRadius={10} />
              </View>
            </SkeletonCard>

            <SkeletonCard height={104}>
              <Skeleton width="45%" height={13} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
                <Skeleton width="28%" height={28} />
                <Skeleton width="28%" height={28} />
                <Skeleton width="28%" height={28} />
              </View>
            </SkeletonCard>

            <SkeletonCard height={160}>
              <Skeleton width="50%" height={13} />
              <Skeleton width="100%" height={92} borderRadius={12} style={{ marginTop: 14 }} />
            </SkeletonCard>

            <SkeletonCard height={120}>
              <Skeleton width="40%" height={13} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
                <Skeleton width="48%" height={54} borderRadius={12} />
                <Skeleton width="48%" height={54} borderRadius={12} />
              </View>
            </SkeletonCard>
          </View>
        ) : (
          <>
            {/* Athlete Identity Hero Card */}
            <ProfileHeroCard
              profile={profile}
              isAuthenticated={isAuthenticated}
              onEditPress={navigateToEditProfile}
              onGymPress={navigateToHomeGym}
              onSharePress={shareAthletePassport}
              onSignInPress={navigateToSignIn}
            />

            {/* Lifetime Athletic Career (Tonnage, Sessions, Time Under Iron) */}
            <LifetimeStatsCard
              totalTonnageTon={lifetimeMilestones.totalTonnageTon}
              totalWorkouts={lifetimeMilestones.totalWorkouts}
              totalHours={lifetimeMilestones.totalHours}
            />

            {/* Consistency Heatmap / Grid Latihan (12 Weeks Matrix) */}
            <WorkoutHeatmapCard
              gridWeeksProp={heatmapData.gridWeeks}
              currentStreakWeeks={heatmapData.currentStreakWeeks}
              totalActiveDays={heatmapData.totalActiveDays}
            />

            {/* Minimalist Vitals 4-Quadrant Card */}
            <VitalsGrid vitals={profile.vitals} />

            {/* Personal Records: SBD Trio (Interactive Progression Curve) */}
            <PersonalRecordsCard records={profile.personalRecords} />
          </>
        )}

        {/* Minimalist Version Footnote */}
        <Text style={styles.versionFootnote}>
          Gymnix v.1
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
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
    letterSpacing: -0.4,
  },
  actionButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: '#24242A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  versionFootnote: {
    color: '#3F3F46',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 0.3,
    marginTop: 8,
    marginBottom: 16,
  },
});
