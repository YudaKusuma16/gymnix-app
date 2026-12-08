/// <reference types="jest" />

// Provide fallback env vars so Supabase client can initialize safely in CI without .env
process.env.EXPO_PUBLIC_SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://test-project.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'test-anon-key';

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({
    execSync: jest.fn(),
    runSync: jest.fn(),
    getAllSync: jest.fn(() => []),
    getFirstSync: jest.fn(() => null),
  })),
}));

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

const mockSecureStoreMap = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((key: string) =>
    Promise.resolve(mockSecureStoreMap.get(key) ?? null)
  ),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockSecureStoreMap.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    mockSecureStoreMap.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock('expo-linear-gradient', () => {
  const mockReact = require('react');
  const { View } = require('react-native');
  const createEl = mockReact.createElement;
  return {
    LinearGradient: ({ children, ...props }: any) =>
      createEl(View, props, children),
  };
});

jest.mock('expo-blur', () => {
  const mockReact = require('react');
  const { View } = require('react-native');
  const createEl = mockReact.createElement;
  return {
    BlurView: ({ children, ...props }: any) =>
      createEl(View, props, children),
  };
});

jest.mock('expo-image', () => {
  const mockReact = require('react');
  const { View } = require('react-native');
  const createEl = mockReact.createElement;
  return {
    Image: (props: any) => createEl(View, props),
  };
});

jest.mock('@expo/vector-icons', () => {
  const mockReact = require('react');
  const { Text } = require('react-native');
  const createEl = mockReact.createElement;
  const MockIcon = ({ name, ...props }: any) =>
    createEl(Text, props, name || 'icon');
  MockIcon.font = {};
  MockIcon.glyphMap = {};
  return {
    Ionicons: MockIcon,
    MaterialCommunityIcons: MockIcon,
  };
});
