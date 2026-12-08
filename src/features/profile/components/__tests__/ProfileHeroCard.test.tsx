import React from 'react';
import { screen, fireEvent } from '@testing-library/react-native';
import { ProfileHeroCard } from '@/features/profile/components/ProfileHeroCard';
import { DEFAULT_PROFILE } from '@/features/profile/services/profileService';
import type { AthleteProfile } from '@/features/profile/types/profile.types';
import { renderWithProviders } from '@/test-utils/renderWithProviders';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      getUser: jest.fn().mockResolvedValue({ data: { user: null } }),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
    from: jest.fn(),
  },
}));

const AUTHENTICATED_PROFILE: AthleteProfile = {
  ...DEFAULT_PROFILE,
  id: '550e8400-e29b-41d4-a716-446655440000',
  fullName: 'Mickel Pratama',
  username: '@mickel_550e',
  initials: 'MP',
  memberSince: '2026',
  homeGym: {
    id: 'gym_1',
    name: 'Iron District Gym',
    distance: '1.2 km',
  },
};

describe('ProfileHeroCard Component (RNTL)', () => {
  it('renders Guest identity and triggers onSignInPress via role query when unauthenticated', async () => {
    const onSignInPress = jest.fn();
    const onEditPress = jest.fn();
    const onGymPress = jest.fn();

    await renderWithProviders(
      <ProfileHeroCard
        profile={DEFAULT_PROFILE}
        isAuthenticated={false}
        onEditPress={onEditPress}
        onGymPress={onGymPress}
        onSignInPress={onSignInPress}
      />
    );

    expect(screen.getByText('User')).toBeTruthy();
    expect(screen.getByText('@user')).toBeTruthy();

    const signInCta = screen.getByRole('button', { name: /sign in to sync/i });
    expect(signInCta).toBeTruthy();

    await fireEvent.press(signInCta);
    expect(onSignInPress).toHaveBeenCalledTimes(1);
  });

  it('renders authenticated athlete info, hides Guest CTA, and fires Edit/Gym actions', async () => {
    const onEditPress = jest.fn();
    const onGymPress = jest.fn();
    const onSignInPress = jest.fn();

    await renderWithProviders(
      <ProfileHeroCard
        profile={AUTHENTICATED_PROFILE}
        isAuthenticated={true}
        onEditPress={onEditPress}
        onGymPress={onGymPress}
        onSignInPress={onSignInPress}
      />
    );

    expect(screen.getByText('Mickel Pratama')).toBeTruthy();
    expect(screen.getByText('@mickel_550e')).toBeTruthy();
    expect(screen.getByText('MP')).toBeTruthy();
    expect(screen.getByText('Iron District Gym')).toBeTruthy();
    expect(screen.queryByText('Sign In to Sync')).toBeNull();

    await fireEvent.press(screen.getByText('Edit Profile'));
    expect(onEditPress).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Iron District Gym'));
    expect(onGymPress).toHaveBeenCalledTimes(1);
  });
});
