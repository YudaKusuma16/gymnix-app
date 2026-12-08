import type { AssistantMessage } from '@/features/assistant/types/assistant.types';

export const DEFAULT_GREETING: AssistantMessage = {
  id: '1',
  sender: 'ai',
  text: 'Halo! Ada yang bisa saya bantu hari ini?',
  timestamp: 'Now',
};

export const QUICK_PROMPTS = [
  {
    id: 'today-split',
    label: "Today's Workout",
    prompt: 'Recommend a workout for today based on my profile and history',
  },
  {
    id: 'meal-plan',
    label: 'Meal Plan',
    prompt: 'Suggest a daily meal plan that fits my fitness goals',
  },
  {
    id: 'eval-progress',
    label: 'Progress Check',
    prompt: 'Review my workout progress, volume, and PRs',
  },
] as const;

export type QuickPrompt = (typeof QUICK_PROMPTS)[number];

export const OFF_TOPIC_REPLY = {
  text: 'Saya khusus membantu seputar program latihan gym, pemilihan gerakan, nutrisi kebugaran, dan fitur di aplikasi Gymnix. Pertanyaan matematika atau topik umum di luar kebugaran tidak dapat diproses.',
  recommendation:
    'Pilih salah satu topik latihan di bawah atau sebutkan target otot yang ingin kamu latih.',
};
