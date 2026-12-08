import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from '@/utils/haptics';
import type { SavedMealPlan } from '@/features/assistant/services/assistantStorageService';

interface SavedMealsListProps {
  plans: SavedMealPlan[];
  bottomPadding: number;
  onEditTitle: (plan: SavedMealPlan) => void;
  onRequestDelete: (plan: SavedMealPlan) => void;
}

export function SavedMealsList({
  plans,
  bottomPadding,
  onEditTitle,
  onRequestDelete,
}: SavedMealsListProps) {
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.savedTabScroll, { paddingBottom: bottomPadding }]}
      style={styles.flexOne}>
      {plans.length === 0 ? (
        <View style={styles.savedEmptyCard}>
          <Ionicons name="restaurant-outline" size={26} color="#71717A" />
          <Text style={styles.savedEmptyTitle}>Belum Ada Menu Tersimpan</Text>
          <Text style={styles.savedEmptySub}>
            Minta rekomendasi menu makanan di tab Chat, lalu tekan &quot;Simpan Menu Makanan&quot;
            untuk menyimpannya di sini.
          </Text>
        </View>
      ) : (
        plans.map((plan) => (
          <View key={plan.id} style={styles.savedMealCard}>
            <View style={styles.savedMealHeader}>
              <View style={styles.flexOne}>
                <Text style={styles.savedMealTitle}>{plan.title}</Text>
                <Text style={styles.savedMealSub}>{plan.subtitle}</Text>
              </View>
              <View style={styles.savedHeaderActions}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    Haptics.selectionAsync();
                    onEditTitle(plan);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 6 }}
                  style={styles.savedActionBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Edit meal title">
                  <Ionicons name="pencil-outline" size={17} color="#71717A" />
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    onRequestDelete(plan);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                  style={styles.savedActionBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Delete meal plan">
                  <Ionicons name="trash-outline" size={17} color="#71717A" />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.savedMealItemsList}>
              {plan.items.map((foodLine, idx) => (
                <View key={`${plan.id}_${idx}`} style={styles.savedMealItemRow}>
                  <Text style={styles.numberBadgeText}>{idx + 1}.</Text>
                  <Text style={styles.listRowText}>{foodLine}</Text>
                </View>
              ))}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  savedTabScroll: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 12,
  },
  savedEmptyCard: {
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#1C1C20',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  savedEmptyTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  savedEmptySub: {
    color: '#71717A',
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 270,
  },
  savedMealCard: {
    backgroundColor: '#0A0A0C',
    borderWidth: 1,
    borderColor: '#1C1C20',
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 16,
  },
  savedMealHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  savedMealTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  savedMealSub: {
    color: '#71717A',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  savedHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  savedActionBtn: {
    padding: 4,
  },
  savedMealItemsList: {
    gap: 4,
  },
  savedMealItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#18181E',
  },
  numberBadgeText: {
    width: 22,
    color: '#E63950',
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  listRowText: {
    flex: 1,
    color: '#F4F4F5',
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '500',
  },
});
