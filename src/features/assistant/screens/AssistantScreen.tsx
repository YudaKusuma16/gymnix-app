import React, { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import * as Haptics from '@/utils/haptics';
import { QUICK_PROMPTS } from '@/features/assistant/constants';
import { useAssistantChat } from '@/features/assistant/hooks/useAssistantChat';
import { useSavedMealPlans } from '@/features/assistant/hooks/useSavedMealPlans';
import type { SavedMealPlan } from '@/features/assistant/services/assistantStorageService';
import type { SuggestedMealPlan, SuggestedRoutine } from '@/features/assistant/types/assistant.types';
import { AssistantHeader, AssistantTab } from '@/features/assistant/components/AssistantHeader';
import { ChatComposer } from '@/features/assistant/components/ChatComposer';
import { ChatHistoryModal } from '@/features/assistant/components/ChatHistoryModal';
import {
  AiMessageBubble,
  TypingIndicator,
  UserMessageBubble,
} from '@/features/assistant/components/ChatMessages';
import { EditMealTitleModal } from '@/features/assistant/components/EditMealTitleModal';
import { SavedMealsList } from '@/features/assistant/components/SavedMealsList';

export function AssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const tabHeight = 54 + (insets.bottom > 0 ? insets.bottom : 6);

  const [activeTab, setActiveTab] = useState<AssistantTab>('chat');
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [savingMealMsgId, setSavingMealMsgId] = useState<string | null>(null);
  const [savedModalInfo, setSavedModalInfo] = useState<{ title: string; count: number } | null>(
    null
  );
  const [mealToDelete, setMealToDelete] = useState<SavedMealPlan | null>(null);
  const [mealToEdit, setMealToEdit] = useState<SavedMealPlan | null>(null);
  const [editingMealTitle, setEditingMealTitle] = useState('');

  const scrollToEndWithDelay = useCallback((delayMs: number) => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, delayMs);
  }, []);

  const handleKeyboardShow = useCallback(() => {
    scrollToEndWithDelay(60);
  }, [scrollToEndWithDelay]);

  const isKeyboardVisible = useKeyboardVisible(tabHeight, handleKeyboardShow);

  const {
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
  } = useAssistantChat({ onScrollToEnd: scrollToEndWithDelay });

  const { savedMealPlans, reloadMealPlans, saveMealPlan, deleteMealPlan, renameMealPlan } =
    useSavedMealPlans();

  const handleOpenHistory = () => {
    Haptics.selectionAsync();
    reloadChatSessions().catch(() => {});
    reloadMealPlans().catch(() => {});
    setHistoryModalVisible(true);
  };

  const handleNewChat = () => {
    startNewChat();
    setActiveTab('chat');
    setHistoryModalVisible(false);
  };

  const handleAddRoutine = async (msgId: string, routine: SuggestedRoutine) => {
    const ok = await saveRoutineFromMessage(msgId, routine);
    if (ok) {
      setSavedModalInfo({ title: routine.title, count: routine.exercises.length });
    }
  };

  const handleStartRoutine = (routine: SuggestedRoutine) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push({
      pathname: '/workout-active',
      params: {
        title: routine.title,
        exercises: JSON.stringify(routine.exercises),
      },
    });
  };

  const handleSaveMeal = async (msgId: string, mealPlan: SuggestedMealPlan) => {
    if (savingMealMsgId === msgId) return;
    setSavingMealMsgId(msgId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await saveMealPlan(mealPlan);
      markMealSaved(msgId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      // ignore offline error
    } finally {
      setSavingMealMsgId(null);
    }
  };

  const handleSaveMealTitle = async () => {
    if (!mealToEdit) return;
    const trimmed = editingMealTitle.trim();
    if (!trimmed) return;
    const target = mealToEdit;
    setMealToEdit(null);
    setEditingMealTitle('');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await renameMealPlan(target.id, trimmed);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <AssistantHeader
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onOpenHistory={handleOpenHistory}
        onNewChat={handleNewChat}
      />

      {activeTab === 'chat' ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
          style={styles.flexOne}>
          <ScrollView
            ref={scrollViewRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: isKeyboardVisible ? 16 : 24 },
            ]}
            style={styles.flexOne}>
            {messages.map((item, idx) =>
              item.sender === 'ai' ? (
                <AiMessageBubble
                  key={`${item.id}_${idx}`}
                  message={item}
                  isSavingRoutine={savingRoutineMsgId === item.id}
                  isSavingMeal={savingMealMsgId === item.id}
                  onAddRoutine={handleAddRoutine}
                  onStartRoutine={handleStartRoutine}
                  onSaveMeal={handleSaveMeal}
                />
              ) : (
                <UserMessageBubble key={`${item.id}_${idx}`} message={item} />
              )
            )}

            {isTyping && <TypingIndicator />}
          </ScrollView>

          <ChatComposer
            value={inputText}
            onChangeText={setInputText}
            onSend={sendMessage}
            quickPrompts={QUICK_PROMPTS}
            bottomMargin={isKeyboardVisible ? 0 : tabHeight}
          />
        </KeyboardAvoidingView>
      ) : (
        <SavedMealsList
          plans={savedMealPlans}
          bottomPadding={tabHeight + 28}
          onEditTitle={(plan) => {
            setMealToEdit(plan);
            setEditingMealTitle(plan.title);
          }}
          onRequestDelete={setMealToDelete}
        />
      )}

      <ChatHistoryModal
        visible={historyModalVisible}
        sessions={chatSessions}
        currentChatId={currentChatId}
        bottomInset={insets.bottom}
        onSelectSession={(sess) => {
          selectChatSession(sess);
          setActiveTab('chat');
          setHistoryModalVisible(false);
        }}
        onDeleteSession={deleteChatSession}
        onClose={() => setHistoryModalVisible(false)}
      />

      <EditMealTitleModal
        visible={mealToEdit !== null}
        title={editingMealTitle}
        onChangeTitle={setEditingMealTitle}
        onSave={handleSaveMealTitle}
        onClose={() => {
          setMealToEdit(null);
          setEditingMealTitle('');
        }}
      />

      <ConfirmModal
        visible={mealToDelete !== null}
        title="Delete Meal Plan?"
        message={`Are you sure you want to remove "${mealToDelete?.title || ''}" from Saved Meals?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        icon="trash-outline"
        backgroundColor="#000000"
        onConfirm={async () => {
          if (!mealToDelete) return;
          const target = mealToDelete;
          setMealToDelete(null);
          await deleteMealPlan(target.id);
        }}
        onCancel={() => setMealToDelete(null)}
      />

      <ConfirmModal
        visible={savedModalInfo !== null}
        title="Added to Workout!"
        message={`Routine "${savedModalInfo?.title || ''}" (${savedModalInfo?.count || 0} exercises) has been saved to Workout > Routine and is ready to use.`}
        confirmLabel="View Workout"
        cancelLabel="Close"
        icon="checkmark-circle-outline"
        backgroundColor="#000000"
        onConfirm={() => {
          setSavedModalInfo(null);
          router.push('/(tabs)/workout');
        }}
        onCancel={() => setSavedModalInfo(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
  },
});
