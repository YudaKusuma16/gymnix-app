import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { QuickPrompt } from '@/features/assistant/constants';

interface ChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (text?: string) => void;
  quickPrompts: readonly QuickPrompt[];
  bottomMargin: number;
}

export function ChatComposer({
  value,
  onChangeText,
  onSend,
  quickPrompts,
  bottomMargin,
}: ChatComposerProps) {
  const canSend = value.trim().length > 0;

  return (
    <View style={[styles.composerDock, { marginBottom: bottomMargin }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.chipsScrollContent}
        style={styles.chipsScroll}>
        {quickPrompts.map((chip) => (
          <TouchableOpacity
            key={chip.id}
            activeOpacity={0.75}
            onPress={() => onSend(chip.prompt)}
            style={styles.promptChip}>
            <Text style={styles.promptChipText}>{chip.label}</Text>
            <Ionicons name="arrow-up-outline" size={11} color="#71717A" />
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.composerRow}>
        <View style={styles.inputContainer}>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder="Ask about workouts, meals, or progress..."
            placeholderTextColor="#52525B"
            style={styles.textInput}
            returnKeyType="send"
            onSubmitEditing={() => onSend()}
            selectionColor="#BE3144"
          />
          {value.length > 0 && (
            <TouchableOpacity
              onPress={() => onChangeText('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color="#52525B" />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={() => onSend()}
          disabled={!canSend}
          activeOpacity={0.8}
          style={[styles.sendButton, !canSend ? styles.sendButtonDisabled : null]}>
          <Ionicons name="arrow-up" size={18} color={canSend ? '#FFFFFF' : '#52525B'} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  composerDock: {
    backgroundColor: 'rgba(0, 0, 0, 0.96)',
    borderTopWidth: 1,
    borderTopColor: '#18181A',
    paddingTop: 10,
    paddingBottom: 10,
  },
  chipsScroll: {
    marginBottom: 10,
  },
  chipsScrollContent: {
    paddingHorizontal: 20,
    gap: 8,
  },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#222226',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    borderCurve: 'continuous',
  },
  promptChipText: {
    color: '#D4D4D8',
    fontSize: 11.5,
    fontWeight: '600',
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 10,
  },
  inputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0C0C0E',
    borderWidth: 1,
    borderColor: '#242429',
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    height: 44,
    gap: 8,
  },
  textInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
    paddingVertical: 0,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: '#BE3144',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#141417',
    borderWidth: 1,
    borderColor: '#222226',
  },
});
