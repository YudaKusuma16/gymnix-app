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
        dbContext,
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
