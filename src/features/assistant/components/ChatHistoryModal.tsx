import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { AiChatSession } from '@/features/assistant/services/assistantStorageService';

interface ChatHistoryModalProps {
  visible: boolean;
  sessions: AiChatSession[];
  currentChatId: string;
  bottomInset: number;
  onSelectSession: (session: AiChatSession) => void;
  onDeleteSession: (chatId: string) => void;
  onClose: () => void;
}

export function ChatHistoryModal({
  visible,
  sessions,
  currentChatId,
  bottomInset,
  onSelectSession,
  onDeleteSession,
  onClose,
}: ChatHistoryModalProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: Math.max(bottomInset, 16) + 10 }]}
          onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.modalTitle}>Chat History</Text>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}>
            {sessions.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No saved chat history yet.</Text>
              </View>
            ) : (
              sessions.map((sess) => {
                const isCurrent = sess.id === currentChatId;
                return (
                  <TouchableOpacity
                    key={sess.id}
                    activeOpacity={0.8}
                    onPress={() => onSelectSession(sess)}
                    style={[styles.itemCard, isCurrent && styles.itemCardActive]}>
                    <View style={styles.flexOne}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {sess.title}
                      </Text>
                      {sess.lastMessage ? (
                        <Text style={styles.itemPreview} numberOfLines={1}>
                          {sess.lastMessage}
                        </Text>
                      ) : null}
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() => onDeleteSession(sess.id)}>
                      <Ionicons name="trash-outline" size={16} color="#71717A" />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxHeight: '72%',
    backgroundColor: '#161619',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    paddingTop: 10,
    paddingHorizontal: 18,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#52525B',
    alignSelf: 'center',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  listScroll: {
    maxHeight: 380,
  },
  listContent: {
    gap: 10,
    paddingBottom: 12,
  },
  emptyBox: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  emptyText: {
    color: '#71717A',
    fontSize: 13,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#1E1E22',
    borderWidth: 1,
    borderColor: '#2A2A30',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  itemCardActive: {
    borderColor: '#BE3144',
    backgroundColor: 'rgba(190, 49, 68, 0.12)',
  },
  itemTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  itemPreview: {
    color: '#A1A1AA',
    fontSize: 12,
    marginTop: 2,
  },
});
