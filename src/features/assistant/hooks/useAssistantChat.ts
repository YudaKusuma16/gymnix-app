import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import * as Haptics from '@/utils/haptics';
import { profileService } from '@/features/profile/services/profileService';
import { workoutService } from '@/features/workout/services/workoutService';
import {
  AiChatSession,
  assistantStorageService,
} from '@/features/assistant/services/assistantStorageService';
import {
  buildDatabaseContext,
  resetAssistantContextCache,
} from '@/features/assistant/services/assistantContextService';
import { aiChatService } from '@/features/assistant/services/aiChatService';
import { DEFAULT_GREETING, OFF_TOPIC_REPLY } from '@/features/assistant/constants';
import type {
  AssistantMessage as Message,
  SuggestedRoutine,
} from '@/features/assistant/types/assistant.types';
import {
  getCasualGreetingOrAckReply,
  isOffTopicOrMathQuery,
} from '@/features/assistant/utils/aiResponseParser';
import { createMessageId, getCurrentTime } from '@/features/assistant/utils/assistantHelpers';

interface UseAssistantChatOptions {
  /** Called whenever the message list should scroll to the bottom. Should be stable. */
  onScrollToEnd?: (delayMs: number) => void;
}

function buildChatSession(chatId: string, msgs: Message[]): AiChatSession | null {
  const firstUser = msgs.find((m) => m.sender === 'user');
  if (!firstUser) return null;
  const lastMsg = msgs[msgs.length - 1];
  return {
    id: chatId,
    title: (firstUser.text || 'AI Chat').trim().slice(0, 46) || 'AI Chat',
    lastMessage: (lastMsg?.text || '').replace(/\s+/g, ' ').slice(0, 80),
    updatedAt: new Date().toISOString(),
    messages: msgs,
  };
}

export function useAssistantChat({ onScrollToEnd }: UseAssistantChatOptions = {}) {
  const requestIdRef = useRef(0);
  const initialGreetingRef = useRef<Message>(DEFAULT_GREETING);
  const athleteNameRef = useRef('');
  const lastAuthUserIdRef = useRef<string | null | undefined>(undefined);

  const [messages, setMessages] = useState<Message[]>([DEFAULT_GREETING]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [chatSessions, setChatSessions] = useState<AiChatSession[]>([]);
  const [currentChatId, setCurrentChatId] = useState(() => `chat_${Date.now()}`);
  const [savingRoutineMsgId, setSavingRoutineMsgId] = useState<string | null>(null);

  const scrollToEnd = useCallback(
    (delayMs: number) => onScrollToEnd?.(delayMs),
    [onScrollToEnd]
  );

  const reloadChatSessions = useCallback(async () => {
    const chats = await assistantStorageService.getChatSessions();
    setChatSessions(chats);
  }, []);

  const persistChatMessages = useCallback(async (chatId: string, msgs: Message[]) => {
    const session = buildChatSession(chatId, msgs);
    if (!session) return;
    await assistantStorageService.saveChatSession(session);
    setChatSessions((prev) => [session, ...prev.filter((c) => c.id !== chatId)]);
  }, []);

  // Initial load of stored chat sessions
  useEffect(() => {
    let active = true;
    assistantStorageService
      .getChatSessions()
      .then((chats) => {
        if (active) setChatSessions(chats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Personalized greeting + reset conversation when the signed-in user changes
  useEffect(() => {
    let mounted = true;

    const refreshGreetingForActiveUser = async (resetConversation: boolean) => {
      try {
        resetAssistantContextCache();
        buildDatabaseContext('').catch(() => {});

        const profile = await profileService.getProfile();
        if (!mounted) return;

        const hasCustomName =
          profile.fullName && profile.fullName !== 'User' && profile.fullName !== 'Athlete';
        const firstName = hasCustomName ? profile.fullName.split(' ')[0] : '';
        athleteNameRef.current = firstName;

        const personalizedGreeting: Message = {
          id: '1',
          sender: 'ai',
          text: firstName
            ? `Halo, ${firstName}! Ada yang bisa saya bantu hari ini?`
            : 'Halo! Ada yang bisa saya bantu hari ini?',
          timestamp: getCurrentTime(),
        };
        initialGreetingRef.current = personalizedGreeting;

        if (resetConversation) {
          requestIdRef.current += 1;
          setIsTyping(false);
          setInputText('');
          setMessages([personalizedGreeting]);
        } else {
          setMessages((prev) =>
            prev.length !== 1 || prev[0].id !== '1' ? prev : [personalizedGreeting]
          );
        }
      } catch {
        if (resetConversation && mounted) {
          setMessages([DEFAULT_GREETING]);
        }
      }
    };

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        lastAuthUserIdRef.current = session?.user?.id ?? null;
        refreshGreetingForActiveUser(false);
      })
      .catch(() => {
        refreshGreetingForActiveUser(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user?.id ?? null;
      const userChanged =
        lastAuthUserIdRef.current !== undefined && lastAuthUserIdRef.current !== nextUserId;
      lastAuthUserIdRef.current = nextUserId;
      if (userChanged) refreshGreetingForActiveUser(true);
    });

    return () => {
      mounted = false;
      requestIdRef.current += 1;
      subscription.unsubscribe();
    };
  }, []);

  const startNewChat = useCallback(() => {
    Haptics.selectionAsync();
    requestIdRef.current += 1;
    setIsTyping(false);
    setCurrentChatId(`chat_${createMessageId()}`);
    setMessages([{ ...initialGreetingRef.current, timestamp: getCurrentTime() }]);
  }, []);

  const selectChatSession = useCallback((sess: AiChatSession) => {
    Haptics.selectionAsync();
    requestIdRef.current += 1;
    setIsTyping(false);
    setCurrentChatId(sess.id);
    setMessages(
      sess.messages.length > 0
        ? sess.messages
        : [{ ...initialGreetingRef.current, timestamp: getCurrentTime() }]
    );
  }, []);

  const deleteChatSession = useCallback(
    async (chatId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await assistantStorageService.deleteChatSession(chatId);
      setChatSessions((prev) => prev.filter((c) => c.id !== chatId));
      if (chatId === currentChatId) startNewChat();
    },
    [currentChatId, startNewChat]
  );

  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text) return;

    const currentReqId = ++requestIdRef.current;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const userMsg: Message = {
      id: createMessageId(),
      sender: 'user',
      text,
      timestamp: getCurrentTime(),
    };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInputText('');
    scrollToEnd(80);

    const appendLocalAiReply = (aiText: string, recommendation?: string) => {
      setIsTyping(false);
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          sender: 'ai',
          text: aiText,
          recommendation,
          timestamp: getCurrentTime(),
        },
      ]);
      scrollToEnd(80);
    };

    const casualReply = getCasualGreetingOrAckReply(text, athleteNameRef.current);
    if (casualReply) {
      appendLocalAiReply(casualReply);
      return;
    }

    if (isOffTopicOrMathQuery(text)) {
      appendLocalAiReply(OFF_TOPIC_REPLY.text, OFF_TOPIC_REPLY.recommendation);
      return;
    }

    setIsTyping(true);

    try {
      const reply = await aiChatService.requestReply(text, updatedMessages);
      if (currentReqId !== requestIdRef.current) return;

      const aiMsg: Message = {
        id: createMessageId(),
        sender: 'ai',
        ...reply,
        timestamp: getCurrentTime(),
      };
      const nextMessages = [...updatedMessages, aiMsg];
      setMessages(nextMessages);
      persistChatMessages(currentChatId, nextMessages).catch(() => {});
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      if (currentReqId !== requestIdRef.current) return;
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          sender: 'ai',
          text: `Koneksi terputus: ${err?.message || 'Silakan coba kirim ulang.'}`,
          timestamp: getCurrentTime(),
          isError: true,
        },
      ]);
    } finally {
      if (currentReqId === requestIdRef.current) {
        setIsTyping(false);
        scrollToEnd(100);
      }
    }
  };

  /** Saves an AI-suggested routine to Workout. Resolves `true` on success. */
  const saveRoutineFromMessage = async (
    msgId: string,
    routine: SuggestedRoutine
  ): Promise<boolean> => {
    if (savingRoutineMsgId === msgId) return false;
    setSavingRoutineMsgId(msgId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      await workoutService.createCustomSplit({
        title: routine.title,
        defaultExercises: routine.exercises,
      });
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === msgId ? { ...m, savedRoutine: true } : m));
        persistChatMessages(currentChatId, next).catch(() => {});
        return next;
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return true;
    } catch {
      return false; // ignore offline error
    } finally {
      setSavingRoutineMsgId(null);
    }
  };

  /** Marks a message's meal plan as saved and persists the conversation. */
  const markMealSaved = (msgId: string) => {
    setMessages((prev) => {
      const next = prev.map((m) => (m.id === msgId ? { ...m, savedMeal: true } : m));
      persistChatMessages(currentChatId, next).catch(() => {});
      return next;
    });
  };

  return {
    messages,
    inputText,
    setInputText,
    isTyping,
    chatSessions,
    currentChatId,
    savingRoutineMsgId,
    sendMessage,
    startNewChat,
    selectChatSession,
    deleteChatSession,
    reloadChatSessions,
    saveRoutineFromMessage,
    markMealSaved,
  };
}
