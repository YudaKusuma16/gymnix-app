import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface EditMealTitleModalProps {
  visible: boolean;
  title: string;
  onChangeTitle: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
}

export function EditMealTitleModal({
  visible,
  title,
  onChangeTitle,
  onSave,
  onClose,
}: EditMealTitleModalProps) {
  const canSave = title.trim().length > 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}>
        <Pressable style={styles.backdropPressable} onPress={onClose}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Edit Meal Title</Text>
            <TextInput
              value={title}
              onChangeText={onChangeTitle}
              placeholder="Meal plan title..."
              placeholderTextColor="#52525B"
              autoFocus
              maxLength={80}
              returnKeyType="done"
              onSubmitEditing={onSave}
              style={styles.input}
            />
            <View style={styles.actions}>
              <TouchableOpacity activeOpacity={0.75} onPress={onClose} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={!canSave}
                onPress={onSave}
                style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}>
                <Text style={styles.saveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  backdropPressable: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#1F1F24',
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 18,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#27272A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#27272A',
  },
  cancelText: {
    color: '#D4D4D8',
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#BE3144',
  },
  saveBtnDisabled: {
    opacity: 0.45,
  },
  saveText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
