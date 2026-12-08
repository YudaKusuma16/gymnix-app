import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FONTS } from '@/constants/typography';

export interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string | null;
  destructive?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'] | null;
  backgroundColor?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Reusable dark OLED confirmation dialog modal for consistent in-app confirmations.
 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  backgroundColor,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const accentColor = destructive ? '#EF4444' : '#BE3144';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[
            styles.card,
            backgroundColor ? { backgroundColor } : null,
          ]}
          onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.actionsRow}>
            {cancelLabel !== null && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={onCancel}
                style={styles.cancelButton}>
                <Text style={styles.cancelText}>{cancelLabel}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              activeOpacity={0.82}
              onPress={onConfirm}
              style={[
                styles.confirmButton,
                { backgroundColor: accentColor },
                cancelLabel === null && { flex: 1 },
              ]}>
              <Text style={styles.confirmText}>{confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#000000',
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: '#24242C',
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: 'center',
  },
  title: {
    fontFamily: FONTS.extrabold,
    color: '#FFFFFF',
    fontSize: 17,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  message: {
    fontFamily: FONTS.regular,
    color: '#9CA3AF',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 20,
    width: '100%',
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#18181E',
    borderWidth: 1,
    borderColor: '#272730',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FONTS.bold,
    color: '#D4D4D8',
    fontSize: 14,
  },
  confirmButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    fontFamily: FONTS.extrabold,
    color: '#FFFFFF',
    fontSize: 14,
  },
});
