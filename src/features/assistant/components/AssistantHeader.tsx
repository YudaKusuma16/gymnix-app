import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from '@/utils/haptics';

export type AssistantTab = 'chat' | 'saved';

interface AssistantHeaderProps {
  activeTab: AssistantTab;
  onChangeTab: (tab: AssistantTab) => void;
  onOpenHistory: () => void;
  onNewChat: () => void;
}

const TABS: { key: AssistantTab; label: string }[] = [
  { key: 'chat', label: 'Chat' },
  { key: 'saved', label: 'Saved Meals' },
];

export function AssistantHeader({
  activeTab,
  onChangeTab,
  onOpenHistory,
  onNewChat,
}: AssistantHeaderProps) {
  return (
    <>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Assistant</Text>
          <Text style={styles.headerSubtitle}>TRAINING INTELLIGENCE</Text>
        </View>

        <View style={styles.headerActionsRow}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onOpenHistory}
            style={styles.headerIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Chat history">
            <Ionicons name="time-outline" size={18} color="#D4D4D8" />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onNewChat}
            style={styles.resetButton}
            accessibilityRole="button"
            accessibilityLabel="New chat">
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.resetButtonText}>New Chat</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.tabSwitchContainer}>
        <View style={styles.tabSwitchTrack}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.8}
                onPress={() => {
                  if (isActive) return;
                  Haptics.selectionAsync();
                  onChangeTab(tab.key);
                }}
                style={[styles.tabSwitchBtn, isActive && styles.tabSwitchBtnActive]}>
                <Text style={[styles.tabSwitchText, isActive && styles.tabSwitchTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#18181A',
    backgroundColor: '#000000',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 2,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: '#121215',
    borderWidth: 1,
    borderColor: '#222228',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#121214',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#222226',
  },
  resetButtonText: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '700',
  },
  tabSwitchContainer: {
    paddingHorizontal: 20,
    backgroundColor: '#000000',
  },
  tabSwitchTrack: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#1F1F24',
  },
  tabSwitchBtn: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabSwitchBtnActive: {
    borderBottomColor: '#BE3144',
  },
  tabSwitchText: {
    color: '#71717A',
    fontSize: 14,
    fontWeight: '600',
  },
  tabSwitchTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
