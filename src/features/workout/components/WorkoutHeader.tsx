import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from '@/utils/haptics';

export type WorkoutTab = 'train' | 'routine';

interface WorkoutHeaderProps {
  activeTab: WorkoutTab;
  onChangeTab: (tab: WorkoutTab) => void;
}

const TABS: { key: WorkoutTab; label: string }[] = [
  { key: 'train', label: 'Train' },
  { key: 'routine', label: 'Routine' },
];

export function WorkoutHeader({ activeTab, onChangeTab }: WorkoutHeaderProps) {
  return (
    <>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Workout</Text>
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
    paddingTop: 14,
    paddingBottom: 8,
    backgroundColor: '#000000',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  tabSwitchContainer: {
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: '#18181A',
  },
  tabSwitchTrack: {
    flexDirection: 'row',
  },
  tabSwitchBtn: {
    flex: 1,
    paddingVertical: 12,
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
    fontSize: 15,
    fontWeight: '600',
  },
  tabSwitchTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
