import React from 'react';
import {
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/utils/haptics';
import { useGymList } from '@/features/gyms/hooks/useGymList';
import { GymItem } from '@/features/gyms/types/gym.types';
import { useHasActiveWorkout } from '@/features/workout/components/ActiveWorkoutFloatingBar';

export default function GymsScreen() {
  const insets = useSafeAreaInsets();
  const hasActiveWorkout = useHasActiveWorkout();
  const {
    selectedFilter,
    selectFilter,
    searchQuery,
    setSearchQuery,
    filterChips,
    filteredGyms,
    loading,
    refreshing,
    onRefresh,
    locationName,
    errorMessage,
  } = useGymList();

  const handleGymPress = (gym: GymItem) => {
    Haptics.selectionAsync();
    const hasCoords =
      typeof gym.latitude === 'number' && typeof gym.longitude === 'number';
    const address = gym.formattedAddress || gym.address || '';
    // Search by name + address so Maps resolves the actual gym instead of the nearest POI to a raw coordinate
    const query = encodeURIComponent([gym.name, address].filter(Boolean).join(', '));

    const url = Platform.select({
      ios: hasCoords
        ? `maps://?q=${query}&sll=${gym.latitude},${gym.longitude}`
        : `maps://?q=${query}`,
      android: hasCoords
        ? `geo:${gym.latitude},${gym.longitude}?q=${query}`
        : `geo:0,0?q=${query}`,
      default: `https://www.openstreetmap.org/search?query=${query}`,
    });

    if (url) {
      Linking.openURL(url).catch(() => {
        if (hasCoords) {
          Linking.openURL(
            `https://www.openstreetmap.org/?mlat=${gym.latitude}&mlon=${gym.longitude}#map=18/${gym.latitude}/${gym.longitude}`
          ).catch(() => {});
        }
      });
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {/* 1. Top Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Gyms</Text>
          <Text style={styles.headerSubtitle}>NEARBY ATHLETIC CENTERS</Text>
        </View>

        {/* Live Location Indicator */}
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={onRefresh}
          style={styles.locationPill}>
          <Ionicons name="location-sharp" size={13} color="#BE3144" />
          <Text style={styles.locationText} numberOfLines={1}>
            {locationName}
          </Text>
          <Ionicons name="refresh" size={12} color="#71717A" />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#BE3144"
            colors={['#BE3144']}
          />
        }
        contentContainerStyle={[
          styles.scrollBody,
          { paddingBottom: insets.bottom + (hasActiveWorkout ? 156 : 88) },
        ]}>
        {/* Search Input Bar */}
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={17} color="#71717A" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search gym by name, brand, or area..."
            placeholderTextColor="#52525B"
            style={styles.searchInput}
            selectionColor="#BE3144"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color="#71717A" />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Chips Horizontal Scroll */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filterScrollContent}>
          {filterChips.map((chip) => {
            const isSelected = selectedFilter === chip;
            return (
              <TouchableOpacity
                key={chip}
                onPress={() => selectFilter(chip)}
                activeOpacity={0.7}
                style={[
                  styles.filterChip,
                  isSelected ? styles.filterChipActive : styles.filterChipInactive,
                ]}>
                <Text
                  style={[
                    styles.filterChipText,
                    isSelected ? styles.filterChipTextActive : styles.filterChipTextInactive,
                  ]}>
                  {chip}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Skeleton Loading */}
        {loading && !refreshing ? (
          <View style={{ gap: 12, marginTop: 8 }}>
            {[1, 2, 3, 4].map((idx) => (
              <SkeletonCard key={idx} height={96}>
                <View style={{ gap: 8 }}>
                  <Skeleton width="62%" height={16} />
                  <Skeleton width="42%" height={12} />
                  <Skeleton width="78%" height={11} />
                </View>
              </SkeletonCard>
            ))}
          </View>
        ) : errorMessage ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="cloud-offline-outline" size={44} color="#BE3144" />
            <Text style={styles.emptyTitle}>Unable to load gyms</Text>
            <Text style={styles.emptyDesc}>{errorMessage}</Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onRefresh}
              style={styles.retryBtn}>
              <Ionicons name="refresh" size={15} color="#FFFFFF" />
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : filteredGyms.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="location-outline" size={44} color="#3F3F46" />
            <Text style={styles.emptyTitle}>No gyms found nearby</Text>
            <Text style={styles.emptyDesc}>
              Try adjusting your search query, clearing filters, or pulling down to refresh GPS location.
            </Text>
          </View>
        ) : (
          <View style={styles.gymList}>
            {filteredGyms.map((gym) => (
              <TouchableOpacity
                key={gym.id}
                activeOpacity={0.8}
                onPress={() => handleGymPress(gym)}
                style={styles.gymCard}>
                <View style={styles.gymInfoCol}>
                  {/* Name & Distance/Time */}
                  <View style={styles.gymNameRow}>
                    <Text style={styles.gymName} numberOfLines={1}>
                      {gym.name}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color="#52525B" />
                  </View>

                  <View style={styles.gymMetaRow}>
                    <Ionicons name="navigate-outline" size={13} color="#BE3144" />
                    <Text style={styles.gymSubline} numberOfLines={1}>
                      {gym.distance.replace(/\s*•\s*/g, ' ')}
                    </Text>
                  </View>

                  {/* Feature Tags */}
                  {gym.tags.length > 0 && (
                    <View style={styles.tagsRow}>
                      {gym.tags.slice(0, 3).map((tag, idx) => (
                        <View key={idx} style={styles.tagBadge}>
                          <Text style={styles.tagText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Hours or Address */}
                  {(gym.openHours || gym.formattedAddress || gym.address) ? (
                    <Text style={styles.openHoursText} numberOfLines={1}>
                      {gym.openHours || gym.formattedAddress || gym.address}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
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
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    color: '#71717A',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121214',
    borderWidth: 1,
    borderColor: '#24242A',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    gap: 6,
    maxWidth: 160,
  },
  locationText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  scrollBody: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#1E1E22',
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    padding: 0,
  },
  filterScroll: {
    marginBottom: 16,
  },
  filterScrollContent: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  filterChipActive: {
    backgroundColor: '#BE3144',
    borderColor: '#BE3144',
  },
  filterChipInactive: {
    backgroundColor: '#0A0A0A',
    borderColor: '#1E1E22',
  },
  filterChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  filterChipTextInactive: {
    color: '#71717A',
  },
  loadingContainer: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#71717A',
    fontSize: 12.5,
    fontWeight: '600',
  },
  emptyContainer: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  emptyDesc: {
    color: '#71717A',
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 18,
  },
  retryBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#BE3144',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  tagBadge: {
    backgroundColor: '#121214',
    borderWidth: 1,
    borderColor: '#24242A',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderCurve: 'continuous',
  },
  tagText: {
    color: '#A1A1AA',
    fontSize: 10.5,
    fontWeight: '600',
  },
  gymList: {
    gap: 12,
  },
  gymCard: {
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#1E1E22',
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 16,
  },
  gymInfoCol: {
    flex: 1,
  },
  gymNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  gymName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
    marginRight: 8,
  },
  gymMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  gymSubline: {
    color: '#D4D4D8',
    fontSize: 12.5,
    fontWeight: '600',
  },
  openHoursText: {
    color: '#71717A',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 8,
  },
});
