import React from 'react';
import { screen, fireEvent } from '@testing-library/react-native';
import { ExerciseCard } from '@/features/exercises/components/ExerciseCard';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import { renderWithProviders } from '@/test-utils/renderWithProviders';

const MOCK_EXERCISE: ExerciseItem = {
  id: '0025',
  name: 'barbell bench press',
  equipment: 'barbell',
  category: 'strength',
  primary_muscles: ['chest'],
  secondary_muscles: ['triceps', 'shoulders'],
  instructions: ['Lower the bar to mid-chest and press up explosively.'],
  images: [],
};

describe('ExerciseCard Component (RNTL)', () => {
  it('renders formatted exercise title, primary muscle, and equipment', async () => {
    await renderWithProviders(
      <ExerciseCard
        exercise={MOCK_EXERCISE}
        isWorkoutMode={false}
        onPress={jest.fn()}
      />
    );

    expect(screen.getByText('Barbell Bench Press')).toBeTruthy();
    expect(screen.getByText('Chest')).toBeTruthy();
    expect(screen.getByText('Barbell')).toBeTruthy();
  });

  it('calls onPress with exercise item when tapped in browse mode', async () => {
    const onPress = jest.fn();

    await renderWithProviders(
      <ExerciseCard
        exercise={MOCK_EXERCISE}
        isWorkoutMode={false}
        onPress={onPress}
      />
    );

    await fireEvent.press(screen.getByText('Barbell Bench Press'));
    expect(onPress).toHaveBeenCalledWith(MOCK_EXERCISE);
  });

  it('renders selection toggle icon and calls onToggleSelect in workout mode', async () => {
    const onPress = jest.fn();
    const onToggleSelect = jest.fn();

    const { rerender } = await renderWithProviders(
      <ExerciseCard
        exercise={MOCK_EXERCISE}
        isWorkoutMode={true}
        isSelected={false}
        onPress={onPress}
        onToggleSelect={onToggleSelect}
      />
    );

    // Unselected workout mode shows 'add' icon
    await fireEvent.press(screen.getByText('add'));
    expect(onToggleSelect).toHaveBeenCalledWith(MOCK_EXERCISE);

    // Selected state renders 'checkmark' icon
    await rerender(
      <ExerciseCard
        exercise={MOCK_EXERCISE}
        isWorkoutMode={true}
        isSelected={true}
        onPress={onPress}
        onToggleSelect={onToggleSelect}
      />
    );
    expect(screen.getByText('checkmark')).toBeTruthy();
  });
});
