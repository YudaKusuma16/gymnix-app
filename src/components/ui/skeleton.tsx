import React, { useEffect } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Smooth UI-thread pulsing skeleton placeholder for OLED dark surfaces.
 */
export function Skeleton({
  width = '100%',
  height = 16,
  borderRadius = 10,
  style,
}: SkeletonProps) {
  const opacity = useSharedValue(0.35);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(0.75, {
        duration: 850,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
    return () => {
      cancelAnimation(opacity);
    };
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: '#18181D',
        },
        animatedStyle,
        style,
      ]}
    />
  );
}

interface SkeletonCardProps {
  height?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

export function SkeletonCard({
  height,
  style,
  children,
}: SkeletonCardProps) {
  return (
    <View
      style={[
        {
          backgroundColor: '#0A0A0D',
          borderWidth: 1,
          borderColor: '#18181D',
          borderRadius: 16,
          padding: 16,
          ...(height ? { minHeight: height } : {}),
        },
        style,
      ]}>
      {children}
    </View>
  );
}
