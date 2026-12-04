import * as Haptics from '@/utils/haptics';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface WheelPickerOption<T> {
  label: string;
  value: T;
}

interface WheelPickerModalProps<T> {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: WheelPickerOption<T>[];
  selectedValue: T;
  onConfirm: (value: T) => void;
  onClose: () => void;
  confirmLabel?: string;
}

const ITEM_HEIGHT = 48;
const VISIBLE_ROWS = 3;
const PICKER_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS;

/**
 * Reusable slide-up wheel picker bottom sheet modal.
 */
export function WheelPickerModal<T>({
  visible,
  title,
  subtitle,
  options,
  selectedValue,
  onConfirm,
  onClose,
  confirmLabel = 'Done',
}: WheelPickerModalProps<T>) {
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<WheelPickerOption<T>>>(null);

  const initialIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === selectedValue)
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [prevSyncKey, setPrevSyncKey] = useState(`${visible}-${initialIndex}`);
  const activeIndexRef = useRef(initialIndex);

  const syncKey = `${visible}-${initialIndex}`;
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (visible) {
      setActiveIndex(initialIndex);
    }
  }

  useEffect(() => {
    if (!visible) return;
    activeIndexRef.current = initialIndex;

    const timer = setTimeout(() => {
      listRef.current?.scrollToOffset({
        offset: initialIndex * ITEM_HEIGHT,
        animated: false,
      });
    }, 30);

    return () => clearTimeout(timer);
  }, [visible, initialIndex]);

  const updateIndexFromOffset = (offsetY: number) => {
    const rawIdx = Math.round(offsetY / ITEM_HEIGHT);
    const clampedIdx = Math.max(0, Math.min(options.length - 1, rawIdx));
    if (clampedIdx !== activeIndexRef.current) {
      activeIndexRef.current = clampedIdx;
      setActiveIndex(clampedIdx);
      Haptics.selectionAsync();
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    updateIndexFromOffset(e.nativeEvent.contentOffset.y);
  };

  const handleItemPress = (idx: number) => {
    activeIndexRef.current = idx;
    setActiveIndex(idx);
    Haptics.selectionAsync();
    listRef.current?.scrollToOffset({
      offset: idx * ITEM_HEIGHT,
      animated: true,
    });
  };

  const handleConfirm = () => {
    const chosen = options[activeIndexRef.current] ?? options[0];
    if (chosen) {
      onConfirm(chosen.value);
    }
    onClose();
  };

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

          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>

          <View style={styles.divider} />

          {/* Snap Wheel Picker */}
          <View style={styles.pickerContainer}>
            {/* Center Selection Highlight Pill */}
            <View pointerEvents="none" style={styles.selectionHighlight} />

            <FlatList
              ref={listRef}
              data={options}
              keyExtractor={(item, idx) => `${item.label}-${idx}`}
              showsVerticalScrollIndicator={false}
              snapToInterval={ITEM_HEIGHT}
              decelerationRate="fast"
              bounces={false}
              scrollEventThrottle={16}
              onScroll={handleScroll}
              onMomentumScrollEnd={handleScroll}
              contentContainerStyle={styles.listContent}
              getItemLayout={(_, index) => ({
                length: ITEM_HEIGHT,
                offset: ITEM_HEIGHT * index,
                index,
              })}
              renderItem={({ item, index }) => {
                const isSelected = index === activeIndex;
                return (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleItemPress(index)}
                    style={styles.itemRow}>
                    <Text
                      style={[
                        styles.itemText,
                        isSelected && styles.itemTextSelected,
                      ]}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              }}
            />
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleConfirm}
            style={styles.doneBtn}>
            <Text style={styles.doneBtnText}>{confirmLabel}</Text>
          </TouchableOpacity>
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
  header: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    color: '#A1A1AA',
    fontSize: 13.5,
    fontWeight: '500',
    marginTop: 4,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#2A2A30',
    marginHorizontal: -18,
  },
  pickerContainer: {
    height: PICKER_HEIGHT,
    marginVertical: 14,
    justifyContent: 'center',
  },
  selectionHighlight: {
    position: 'absolute',
    top: ITEM_HEIGHT,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT,
    backgroundColor: '#1E1E22',
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  listContent: {
    paddingVertical: ITEM_HEIGHT,
  },
  itemRow: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    color: '#71717A',
    fontSize: 16,
    fontWeight: '600',
  },
  itemTextSelected: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
  },
  doneBtn: {
    width: '100%',
    height: 48,
    backgroundColor: '#BE3144',
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
