import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GRADIENTS } from '@/constants/gradients';
import { FormattedMessageText } from '@/features/assistant/components/FormattedMessageText';
import type {
  AssistantMessage,
  SuggestedMealPlan,
  SuggestedRoutine,
} from '@/features/assistant/types/assistant.types';

function CoachMetaRow({ timestamp }: { timestamp?: string }) {
  return (
    <View style={styles.aiMetaRow}>
      <View style={styles.coachBadgeDot} />
      <Text style={styles.aiSenderLabel}>GYMNIX COACH</Text>
      {timestamp ? <Text style={styles.timestampText}>{timestamp}</Text> : null}
    </View>
  );
}

interface AiMessageBubbleProps {
  message: AssistantMessage;
  isSavingRoutine: boolean;
  isSavingMeal: boolean;
  onAddRoutine: (msgId: string, routine: SuggestedRoutine) => void;
  onStartRoutine: (routine: SuggestedRoutine) => void;
  onSaveMeal: (msgId: string, mealPlan: SuggestedMealPlan) => void;
}

export function AiMessageBubble({
  message,
  isSavingRoutine,
  isSavingMeal,
  onAddRoutine,
  onStartRoutine,
  onSaveMeal,
}: AiMessageBubbleProps) {
  const { suggestedRoutine, suggestedMealPlan } = message;

  return (
    <View style={styles.aiMessageGroup}>
      <CoachMetaRow timestamp={message.timestamp} />

      <View style={[styles.aiCard, message.isError ? styles.aiCardError : null]}>
        <LinearGradient
          colors={[...GRADIENTS.cardGlowSubtle]}
          locations={[0, 0.4, 1]}
          start={{ x: 1, y: 0 }}
          end={{ x: 0.1, y: 0.9 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={styles.aiBodyContent}>
          <FormattedMessageText text={message.text} />
        </View>

        {message.recommendation ? (
          <View style={styles.recommendationBox}>
            <View style={styles.recommendationHeader}>
              <Ionicons name="arrow-forward-circle" size={13} color="#BE3144" />
              <Text style={styles.recommendationLabel}>NEXT STEP</Text>
            </View>
            <Text style={styles.recommendationText}>{message.recommendation}</Text>
          </View>
        ) : null}

        {suggestedRoutine ? (
          <View style={styles.actionRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={message.savedRoutine || isSavingRoutine}
              onPress={() => onAddRoutine(message.id, suggestedRoutine)}
              style={[styles.secondaryBtn, message.savedRoutine ? styles.secondaryBtnSaved : null]}>
              <Ionicons
                name={message.savedRoutine ? 'checkmark-circle' : 'add-circle-outline'}
                size={15}
                color={message.savedRoutine ? '#10B981' : '#FFFFFF'}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.secondaryBtnText,
                  message.savedRoutine ? styles.secondaryBtnTextSaved : null,
                ]}>
                {message.savedRoutine
                  ? 'Added to Workout'
                  : isSavingRoutine
                    ? 'Saving...'
                    : 'Add to Workout'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => onStartRoutine(suggestedRoutine)}
              style={styles.startBtn}>
              <Ionicons name="play" size={13} color="#FFFFFF" />
              <Text style={styles.startBtnText}>Start</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {suggestedMealPlan ? (
          <View style={styles.actionRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={message.savedMeal || isSavingMeal}
              onPress={() => onSaveMeal(message.id, suggestedMealPlan)}
              style={[styles.secondaryBtn, message.savedMeal ? styles.secondaryBtnSaved : null]}>
              <Ionicons
                name={message.savedMeal ? 'checkmark-circle' : 'bookmark-outline'}
                size={15}
                color={message.savedMeal ? '#10B981' : '#FFFFFF'}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.secondaryBtnText,
                  message.savedMeal ? styles.secondaryBtnTextSaved : null,
                ]}>
                {message.savedMeal
                  ? 'Saved Meals'
                  : isSavingMeal
                    ? 'Saving...'
                    : 'Save Meal Plan'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function UserMessageBubble({ message }: { message: AssistantMessage }) {
  return (
    <View style={styles.userMessageGroup}>
      <View style={styles.userBubble}>
        <Text style={styles.userBubbleText}>{message.text}</Text>
      </View>
      <Text style={styles.userTimestamp}>{message.timestamp}</Text>
    </View>
  );
}

export function TypingIndicator() {
  return (
    <View style={styles.aiMessageGroup}>
      <CoachMetaRow />
      <View style={styles.typingCard}>
        <ActivityIndicator size="small" color="#BE3144" />
        <Text style={styles.typingText}>Menyusun rekomendasi dari data latihan...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  aiMessageGroup: {
    marginBottom: 18,
    maxWidth: '94%',
  },
  aiMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
    paddingLeft: 2,
  },
  coachBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#BE3144',
  },
  aiSenderLabel: {
    color: '#A1A1AA',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  timestampText: {
    color: '#52525B',
    fontSize: 10,
    fontWeight: '600',
    marginLeft: 4,
    fontVariant: ['tabular-nums'],
  },
  aiCard: {
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#1C1C20',
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  aiCardError: {
    borderColor: 'rgba(190, 49, 68, 0.4)',
  },
  aiBodyContent: {
    padding: 15,
  },
  recommendationBox: {
    backgroundColor: '#111114',
    borderTopWidth: 1,
    borderTopColor: '#1C1C20',
    borderLeftWidth: 3,
    borderLeftColor: '#BE3144',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  recommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  recommendationLabel: {
    color: '#A1A1AA',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  recommendationText: {
    color: '#F4F4F5',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    paddingHorizontal: 15,
    paddingTop: 12,
    paddingBottom: 15,
    borderTopWidth: 1,
    borderTopColor: '#18181D',
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#18181E',
    borderWidth: 1,
    borderColor: '#2E2E36',
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  secondaryBtnSaved: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  secondaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  secondaryBtnTextSaved: {
    color: '#10B981',
  },
  startBtn: {
    minWidth: 88,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#BE3144',
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  startBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  userMessageGroup: {
    marginBottom: 18,
    alignItems: 'flex-end',
    alignSelf: 'flex-end',
    maxWidth: '82%',
  },
  userBubble: {
    backgroundColor: '#16161A',
    borderWidth: 1,
    borderColor: '#27272C',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  userBubbleText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
  userTimestamp: {
    color: '#52525B',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
    paddingRight: 2,
    fontVariant: ['tabular-nums'],
  },
  typingCard: {
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#1C1C20',
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
  },
  typingText: {
    color: '#8E8E93',
    fontSize: 12.5,
    fontWeight: '500',
  },
});
