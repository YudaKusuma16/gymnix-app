import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from '@/utils/haptics';
import {
  LocalWorkoutSessionRow,
  workoutService,
} from '../services/workoutService';

interface ActiveWorkoutFloatingBarProps {
  bottomOffset: number;
}

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Persistent floating capsule bar shown above the bottom tab bar
 * whenever a workout session is in progress.
 */
export function ActiveWorkoutFloatingBar({
  bottomOffset,
}: ActiveWorkoutFloatingBarProps) {
  const router = useRouter();
  const [activeSession, setActiveSession] =
    useState<LocalWorkoutSessionRow | null>(() =>
      workoutService.getActiveSession()
    );
  const [isPaused, setIsPaused] = useState<boolean>(() =>
    workoutService.isSessionPaused()
  );
  const [elapsedText, setElapsedText] = useState<string>(() =>
    formatSeconds(workoutService.getActiveSessionElapsedSeconds())
  );

  useEffect(() => {
    const unsubscribe = workoutService.subscribeActiveSession((session) => {
      setActiveSession(session);
      setIsPaused(workoutService.isSessionPaused());
      if (session) {
        setElapsedText(
          formatSeconds(workoutService.getActiveSessionElapsedSeconds())
        );
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!activeSession || isPaused) return;

    const interval = setInterval(() => {
      setElapsedText(
        formatSeconds(workoutService.getActiveSessionElapsedSeconds())
      );
    }, 1000);
    return () => clearInterval(interval);
  }, [activeSession, isPaused]);

  if (!activeSession) return null;

  const handleResume = () => {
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

  const handleTogglePause = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextPaused = !isPaused;
    workoutService.setSessionPaused(nextPaused);
    setIsPaused(nextPaused);
    setElapsedText(
      formatSeconds(workoutService.getActiveSessionElapsedSeconds())
    );
  };

  const handleDeletePress = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    Alert.alert(
      'Delete Active Workout?',
      'Are you sure you want to discard this workout session? Unsaved progress will be removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await workoutService.cancelSession(activeSession.id);
          },
        },
      ]
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: bottomOffset }]}>
      <View style={styles.pillContainer}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleResume}
          style={styles.leftContent}
          accessibilityRole="button"
          accessibilityLabel="Resume active workout">
          <View
            style={[
              styles.liveDotOuter,
              isPaused ? styles.pausedDotOuter : null,
            ]}>
            <View
              style={[
                styles.liveDotInner,
                isPaused ? styles.pausedDotInner : null,
              ]}
            />
          </View>

          <View style={styles.textCol}>
            <View style={styles.timerRow}>
              <Text style={styles.timerText}>{elapsedText}</Text>
              {isPaused && (
                <View style={styles.pausedBadge}>
                  <Text style={styles.pausedBadgeText}>PAUSED</Text>
                </View>
              )}
            </View>
            <Text style={styles.workoutNameText} numberOfLines={1}>
              {activeSession.title || 'Active Workout'}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleTogglePause}
            style={[
              styles.playPauseButton,
              isPaused ? styles.playButtonActive : styles.pauseButtonActive,
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={isPaused ? 'Resume timer' : 'Pause timer'}>
            <Ionicons
              name={isPaused ? 'play' : 'pause'}
              size={16}
              color={isPaused ? '#10B981' : '#FBBF24'}
            />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleDeletePress}
            style={styles.trashButton}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Delete active workout">
            <Ionicons name="trash-outline" size={17} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 50,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(18, 18, 22, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.45)',
    borderRadius: 9999,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 12,
  },
  leftContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  liveDotOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(190, 49, 68, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausedDotOuter: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
  },
  liveDotInner: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#BE3144',
  },
  pausedDotInner: {
    backgroundColor: '#F59E0B',
  },
  textCol: {
    flex: 1,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timerText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  pausedBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.38)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  pausedBadgeText: {
    color: '#FBBF24',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  workoutNameText: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 8,
  },
  playPauseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButtonActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  pauseButtonActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  trashButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
