import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface ActionSheetItem {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  destructive?: boolean;
  onPress: () => void;
}

interface ActionSheetModalProps {
  visible: boolean;
  title?: string;
  items: ActionSheetItem[];
  onClose: () => void;
}

/**
 * Reusable slide-up bottom action sheet modal.
 */
export function ActionSheetModal({
  visible,
  title,
  items,
  onClose,
}: ActionSheetModalProps) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
          onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />

          {title ? (
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          ) : null}

          <View style={styles.card}>
            {items.map((item, idx) => (
              <View key={item.label}>
                {idx > 0 && <View style={styles.divider} />}
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    onClose();
                    item.onPress();
                  }}
                  style={styles.item}>
                  <Ionicons
                    name={item.icon}
                    size={item.destructive ? 20 : 19}
                    color={item.destructive ? '#EF4444' : '#FFFFFF'}
                  />
                  <Text
                    style={[
                      styles.itemText,
                      item.destructive && styles.itemTextDestructive,
                    ]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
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
  title: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: '#1E1E22',
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  itemText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  itemTextDestructive: {
    color: '#EF4444',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#2A2A30',
  },
});
