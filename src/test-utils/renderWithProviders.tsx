import React from 'react';
import { render, RenderOptions } from '@testing-library/react-native';
import {
  Metrics,
  SafeAreaProvider,
} from 'react-native-safe-area-context';

const INITIAL_SAFE_AREA_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/**
 * Shared test wrapper providing mobile SafeArea context for RNTL component tests.
 * Follows Week 12 RNTL provider wrapping pattern.
 */
export function renderWithProviders(
  ui: React.ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
) {
  return render(
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      {ui}
    </SafeAreaProvider>,
    options
  );
}
