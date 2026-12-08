/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  testTimeout: 15000,
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: [
    '**/__tests__/**/*.(test|spec).(ts|tsx)',
    '**/*.(test|spec).(ts|tsx)',
  ],
  moduleNameMapper: {
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|nativewind|react-native-css-interop|react-native-reanimated|react-native-worklets|lottie-react-native|react-native-body-highlighter)',
  ],
  collectCoverageFrom: [
    'src/utils/formatters.ts',
    'src/utils/uuid.ts',
    'src/lib/sync/syncQueue.ts',
    'src/features/auth/hooks/useSignIn.ts',
    'src/features/auth/services/authService.ts',
    'src/features/workout/hooks/useWorkoutHub.ts',
    'src/features/workout/utils/workoutHistoryHelpers.ts',
    'src/features/exercises/hooks/useExerciseList.ts',
    'src/features/exercises/components/ExerciseCard.tsx',
    'src/features/profile/components/ProfileHeroCard.tsx',
    'src/features/assistant/utils/assistantHelpers.ts',
    'src/features/assistant/services/aiChatService.ts',
    'src/features/gyms/services/gyms.service.ts',
    'src/components/ui/ConfirmModal.tsx',
  ],
  coverageThreshold: {
    global: {
      statements: 70,
      functions: 70,
      lines: 70,
    },
  },
};
