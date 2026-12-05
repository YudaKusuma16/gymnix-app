import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  GestureResponderHandlers,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '@/utils/haptics';
import {
  LocalWorkoutSessionRow,
  workoutService,
} from '../services/workoutService';

const BUBBLE_SIZE = 62;
const EDGE_MARGIN = 12;

interface ActiveWorkoutFloatingBarProps {
  bottomOffset?: number;
}

export function useHasActiveWorkout(): boolean {
  const [hasActive, setHasActive] = useState<boolean>(() =>
    Boolean(workoutService.getActiveSession())
  );

  useEffect(() => {
    const unsubscribe = workoutService.subscribeActiveSession((session) => {
      setHasActive(Boolean(session));
    });
    return unsubscribe;
  }, []);

  return hasActive;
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
 * Draggable AssistiveTouch-style floating workout bubble.
 * Drag freely anywhere on screen (snaps to left/right edge on release).
 * Tap to expand into the full active workout control bar.
 */
export function ActiveWorkoutFloatingBar({
  bottomOffset = 76,
}: ActiveWorkoutFloatingBarProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [containerSize, setContainerSize] = useState({
    width: winWidth,
    height: winHeight,
  });

  const screenWidth = containerSize.width || winWidth;
  const screenHeight = containerSize.height || winHeight;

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
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<boolean>(false);
  const [expandedTop, setExpandedTop] = useState<number>(120);

  const minY = insets.top + 8;
  const maxY = Math.max(minY, screenHeight - insets.bottom - BUBBLE_SIZE - 8);
  const leftX = EDGE_MARGIN;
  const rightX = Math.max(EDGE_MARGIN, screenWidth - BUBBLE_SIZE - EDGE_MARGIN);

  const defaultY = Math.min(Math.max(screenHeight * 0.62, minY), maxY);

  const posRef = useRef({ x: rightX, y: defaultY });
  const dragStartRef = useRef({ x: rightX, y: defaultY });
  const hasDraggedRef = useRef(false);
  const [pan] = useState(() => new Animated.ValueXY({ x: rightX, y: defaultY }));
  const [panHandlers, setPanHandlers] = useState<GestureResponderHandlers>({});

  const boundsRef = useRef({
    screenWidth,
    screenHeight,
    minY,
    maxY,
    leftX,
    rightX,
    bottomOffset,
  });

  useEffect(() => {
    boundsRef.current = {
      screenWidth,
      screenHeight,
      minY,
      maxY,
      leftX,
      rightX,
      bottomOffset,
    };
    const clampedX =
      posRef.current.x + BUBBLE_SIZE / 2 < screenWidth / 2 ? leftX : rightX;
    const clampedY = Math.min(Math.max(posRef.current.y, minY), maxY);
    posRef.current = { x: clampedX, y: clampedY };
    pan.setValue({ x: clampedX, y: clampedY });
  }, [pan, screenWidth, screenHeight, minY, maxY, leftX, rightX, bottomOffset]);

  const openExpandedRef = useRef<() => void>(() => {});
  useEffect(() => {
    openExpandedRef.current = () => {
      Haptics.selectionAsync();
      const b = boundsRef.current;
      const barHeight = 76;
      const safeExpandedTop = Math.min(
        Math.max(posRef.current.y, b.minY),
        Math.max(b.minY, b.screenHeight - b.bottomOffset - barHeight - 16)
      );
      setExpandedTop(safeExpandedTop);
      setIsExpanded(true);
    };
  });

  useEffect(() => {
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        hasDraggedRef.current = false;
        dragStartRef.current = { ...posRef.current };
      },
      onPanResponderMove: (_, gesture) => {
        if (Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6) {
          hasDraggedRef.current = true;
        }
        const b = boundsRef.current;
        const nextX = Math.min(
          Math.max(dragStartRef.current.x + gesture.dx, b.leftX),
          b.rightX
        );
        const nextY = Math.min(
          Math.max(dragStartRef.current.y + gesture.dy, b.minY),
          b.maxY
        );
        pan.setValue({ x: nextX, y: nextY });
      },
      onPanResponderRelease: (_, gesture) => {
        if (!hasDraggedRef.current) {
          openExpandedRef.current();
          return;
        }

        const b = boundsRef.current;
        const releasedX = Math.min(
          Math.max(dragStartRef.current.x + gesture.dx, b.leftX),
          b.rightX
        );
        const releasedY = Math.min(
          Math.max(dragStartRef.current.y + gesture.dy, b.minY),
          b.maxY
        );
        const snapX =
          releasedX + BUBBLE_SIZE / 2 < b.screenWidth / 2 ? b.leftX : b.rightX;

        posRef.current = { x: snapX, y: releasedY };
        Haptics.selectionAsync();
        Animated.spring(pan, {
          toValue: { x: snapX, y: releasedY },
          useNativeDriver: false,
          friction: 7,
          tension: 70,
        }).start();
      },
    });
    setPanHandlers(responder.panHandlers);
  }, [pan]);

  useEffect(() => {
    const unsubscribe = workoutService.subscribeActiveSession((session) => {
      setActiveSession(session);
      setIsPaused(workoutService.isSessionPaused());
      if (session) {
        setElapsedText(
          formatSeconds(workoutService.getActiveSessionElapsedSeconds())
        );
      } else {
        setIsExpanded(false);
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
    setIsExpanded(false);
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
    setShowDeleteConfirm(true);
  };

  const confirmDeleteActiveWorkout = async () => {
    setShowDeleteConfirm(false);
    setIsExpanded(false);
    await workoutService.cancelSession(activeSession.id);
  };

  const handleCollapse = () => {
    Haptics.selectionAsync();
    setIsExpanded(false);
  };

  const handleContainerLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setContainerSize((prev) =>
        Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height }
      );
    }
  };

  if (isExpanded) {
    return (
      <View
        pointerEvents="box-none"
        style={styles.overlayRoot}
        onLayout={handleContainerLayout}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleCollapse}
          accessibilityLabel="Close workout controls"
        />
        <View
          pointerEvents="box-none"
          style={[styles.expandedWrapper, { top: expandedTop }]}>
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
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Delete active workout">
                <Ionicons name="trash-outline" size={17} color="#EF4444" />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handleCollapse}
                style={styles.collapseButton}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Minimize to floating bubble">
                <Ionicons name="close" size={16} color="#A1A1AA" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <ConfirmModal
          visible={showDeleteConfirm}
          title="Delete Active Workout?"
          message="Are you sure you want to discard this workout session? Unsaved progress will be removed."
          confirmLabel="Delete"
          cancelLabel="Cancel"
          destructive
          icon="trash-outline"
          onConfirm={confirmDeleteActiveWorkout}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={styles.overlayRoot}
      onLayout={handleContainerLayout}>
      <Animated.View
        {...panHandlers}
        style={[
          styles.bubbleOuter,
          isPaused ? styles.bubbleOuterPaused : null,
          {
            transform: [
              { translateX: pan.x },
              { translateY: pan.y },
            ],
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Active workout floating bubble. Tap to open controls or drag to move.">
        <View
          style={[
            styles.bubbleInner,
            isPaused ? styles.bubbleInnerPaused : null,
          ]}>
          <Ionicons
            name={isPaused ? 'pause' : 'barbell'}
            size={18}
            color="#FFFFFF"
          />
          <Text style={styles.bubbleTimerText} numberOfLines={1}>
            {elapsedText}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
  },
  bubbleOuter: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    backgroundColor: 'rgba(190, 49, 68, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 60,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 12,
  },
  bubbleOuterPaused: {
    backgroundColor: 'rgba(245, 158, 11, 0.28)',
  },
  bubbleInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#BE3144',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  bubbleInnerPaused: {
    backgroundColor: '#D97706',
  },
  bubbleTimerText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  expandedWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 65,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(18, 18, 22, 0.97)',
    borderWidth: 1,
    borderColor: 'rgba(190, 49, 68, 0.45)',
    borderRadius: 9999,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 14,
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
  collapseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(161, 161, 170, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(161, 161, 170, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
