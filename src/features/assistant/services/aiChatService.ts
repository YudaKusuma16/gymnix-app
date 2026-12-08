/**
 * AI Chat Service — the single place that talks to the `ai-chat` Supabase Edge Function.
 */

import { supabase } from '@/lib/supabase';
import {
  buildDatabaseContext,
  getCachedAssistantExercises,
  getCachedBaseContext,
} from '@/features/assistant/services/assistantContextService';
import type {
  AssistantMessage,
  SuggestedMealPlan,
  SuggestedRoutine,
} from '@/features/assistant/types/assistant.types';
import {
  extractSuggestedMealPlan,
  extractSuggestedRoutine,
} from '@/features/assistant/utils/aiResponseParser';
import { withTimeout } from '@/features/assistant/utils/assistantHelpers';

type GeminiTurn = { role: 'user' | 'model'; parts: { text: string }[] };

export interface AiReply {
  text: string;
  recommendation?: string;
  suggestedRoutine?: SuggestedRoutine;
  suggestedMealPlan?: SuggestedMealPlan;
}

const HISTORY_WINDOW = 8;
const CONTEXT_TIMEOUT_MS = 3000;

/**
 * Converts the latest chat messages into Gemini `contents`, merging consecutive
 * turns from the same role and dropping leading model turns.
 */
function buildChatHistory(messages: AssistantMessage[], userText: string): GeminiTurn[] {
  const history: GeminiTurn[] = [];

  for (const msg of messages.slice(-HISTORY_WINDOW)) {
    const role = msg.sender === 'user' ? 'user' : 'model';
    const fullText = msg.recommendation
      ? `${msg.text}\nRekomendasi: ${msg.recommendation}`
      : msg.text;

    if (history.length === 0 && role === 'model') continue;

    const prevTurn = history[history.length - 1];
    if (prevTurn && prevTurn.role === role) {
      prevTurn.parts[0].text += `\n${fullText}`;
    } else {
      history.push({ role, parts: [{ text: fullText }] });
    }
  }

  if (history.length === 0) {
    history.push({ role: 'user', parts: [{ text: userText }] });
  }

  return history;
}

function buildSystemPrompt(dbContext: string): string {
  return [
    'You are Gymnix Coach, a direct, no-nonsense strength and hypertrophy coach built into the Gymnix app.',
    '',
    'STRICT DOMAIN GUARDRAILS (NON-NEGOTIABLE):',
    '1. ONLY answer questions directly related to gym workouts, exercises, strength, hypertrophy, calisthenics, mobility, recovery, body metrics/BMI, sports nutrition, or Gymnix app features.',
    '2. NEVER answer, solve, calculate, or explain ANY off-topic questions (such as math problems like "2x3", homework, coding, trivia, politics, or general topics). Do NOT answer first and pivot, and do NOT analogize math problems into sets/reps. Refuse immediately in 1 short sentence.',
    '',
    'GYMNIX APP FEATURES REFERENCE:',
    '- Home Tab: Weekly Volume bar chart, active workout resume banner, today’s recommended session.',
    '- Workout Tab: Start New Workout, browse Exercise Library (filter by muscle & equipment with Muscle Highlighter), log sets/kg/reps with rest timer.',
    '- Gyms Tab: GPS nearby gyms finder (Geoapify).',
    '- Profile Tab: Athlete bio, Body Vitals (height, weight, BMI), Personal Records (SBD), Lifetime Stats, 12-week Consistency Heatmap, Settings.',
    '',
    'CONVERSATIONAL FLOW & STYLE RULES:',
    '1. Be natural and conversational. Match the depth of your answer to what the user actually asks. If the user only greets you, makes small talk, or asks a simple general question, answer naturally and concisely without dumping their height, weight, BMI, PRs, or workout history.',
    '2. Only reference the user’s database profile, PRs, workout history, or the "GYMNIX EXERCISE DATABASE CATALOG" when it is directly relevant to the user’s question (for example, when they ask for a workout program, exercise recommendation, or progress evaluation).',
    '3. When recommending exercises, ONLY pick exercise names from the "GYMNIX EXERCISE DATABASE CATALOG" below. Format exercise lists as numbered lines: "1. Exercise Name — 3 set x 8-12 rep (target/tip)".',
    '4. Write in clean, concise, friendly language matching the user’s language (Indonesian or English). Do NOT use markdown bold (**), headers (#), or robotic filler.',
    '5. Only include a final line starting with "Rekomendasi: " (or "Recommendation: ") when you are giving a specific workout, exercise, or training plan and a concrete next action is helpful. Omit it for simple greetings or brief conversational replies.',
    '',
    dbContext,
  ].join('\n');
}

function parseAiReply(data: any, userText: string): AiReply {
  const parts: { text?: string; thought?: boolean }[] =
    data?.candidates?.[0]?.content?.parts || [];

  const rawReply =
    parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
      .trim() ||
    parts.find((p) => typeof p.text === 'string')?.text?.trim() ||
    'Maaf, belum dapat memproses permintaan tersebut.';

  const cleaned = rawReply.replace(/\*\*/g, '').replace(/^#+\s*/gm, '');
  const recMatch = cleaned.match(/\n*(?:Recommendation|Rekomendasi)\s*:\s*([^\n]+)$/i);

  const body = (recMatch ? cleaned.slice(0, recMatch.index).trim() : cleaned) || cleaned;
  const suggestedRoutine = extractSuggestedRoutine(body, userText, getCachedAssistantExercises());
  const suggestedMealPlan = !suggestedRoutine
    ? extractSuggestedMealPlan(body, userText)
    : undefined;

  return {
    text: body,
    recommendation: recMatch ? recMatch[1].trim() : undefined,
    suggestedRoutine,
    suggestedMealPlan,
  };
}

export const aiChatService = {
  /**
   * Sends the conversation (ending with the user's latest message) to Gymnix Coach.
   * Throws when the Edge Function fails or returns no candidates.
   */
  async requestReply(userText: string, conversation: AssistantMessage[]): Promise<AiReply> {
    const dbContext = await withTimeout(
      buildDatabaseContext(userText),
      CONTEXT_TIMEOUT_MS,
      getCachedBaseContext()
    );

    const { data, error } = await supabase.functions.invoke('ai-chat', {
      body: {
        systemPrompt: buildSystemPrompt(dbContext),
        contents: buildChatHistory(conversation, userText),
        temperature: 0.5,
      },
    });

    if (error || !data?.candidates?.length) {
      throw new Error(error?.message || 'Server sedang padat, silakan coba kirim ulang.');
    }

    return parseAiReply(data, userText);
  },
};
