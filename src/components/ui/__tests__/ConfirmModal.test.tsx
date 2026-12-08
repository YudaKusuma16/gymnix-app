import React from 'react';
import { screen, fireEvent } from '@testing-library/react-native';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { renderWithProviders } from '@/test-utils/renderWithProviders';

describe('ConfirmModal Component (RNTL)', () => {
  it('renders dialog title, message, and triggers onConfirm & onCancel', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();

    await renderWithProviders(
      <ConfirmModal
        visible={true}
        title="Delete Active Workout?"
        message="Are you sure you want to discard this workout session?"
        confirmLabel="Delete"
        cancelLabel="Keep Training"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByText('Delete Active Workout?')).toBeTruthy();
    expect(
      screen.getByText('Are you sure you want to discard this workout session?')
    ).toBeTruthy();

    await fireEvent.press(screen.getByText('Keep Training'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Delete'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('hides cancel button when cancelLabel is null', async () => {
    await renderWithProviders(
      <ConfirmModal
        visible={true}
        title="Session Saved"
        message="Your workout has been synced."
        confirmLabel="Done"
        cancelLabel={null}
        onConfirm={jest.fn()}
        onCancel={jest.fn()}
      />
    );

    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.queryByText('Cancel')).toBeNull();
  });
});
