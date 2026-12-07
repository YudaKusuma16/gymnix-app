import React, { useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as Haptics from '@/utils/haptics';
import { computeProfileInitials, profileService } from '@/features/profile/services/profileService';

export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const cachedProfile = profileService.getCachedProfileSync();

  // Form states (initialized synchronously from cached profile so frame 0 has data)
  const [fullName, setFullName] = useState(
    () => cachedProfile?.fullName || profileService.getCachedAthleteName() || ''
  );
  const [username, setUsername] = useState(() => cachedProfile?.username || '');
  const [homeGym, setHomeGym] = useState(() =>
    cachedProfile?.homeGym?.name && cachedProfile.homeGym.name !== 'No Gym Selected'
      ? cachedProfile.homeGym.name
      : ''
  );
  const [bio, setBio] = useState(() => cachedProfile?.bio || '');
  const [gender, setGender] = useState<'Male' | 'Female'>(() =>
    String(cachedProfile?.gender || '').toLowerCase() === 'female' ? 'Female' : 'Male'
  );
  const [age, setAge] = useState(() =>
    cachedProfile?.age && cachedProfile.age > 0 ? String(cachedProfile.age) : ''
  );
  const [height, setHeight] = useState(() =>
    cachedProfile?.vitals.heightCm && cachedProfile.vitals.heightCm > 0
      ? cachedProfile.vitals.heightCm.toString()
      : ''
  );
  const [weight, setWeight] = useState(() =>
    cachedProfile?.vitals.weightKg && cachedProfile.vitals.weightKg > 0
      ? cachedProfile.vitals.weightKg.toString()
      : ''
  );
  const [goal, setGoal] = useState(() =>
    cachedProfile?.trainingProgram.primaryObjective &&
    cachedProfile.trainingProgram.primaryObjective !== '-'
      ? cachedProfile.trainingProgram.primaryObjective
      : ''
  );
  const [experience, setExperience] = useState(() =>
    cachedProfile?.trainingProgram.experienceLevel &&
    cachedProfile.trainingProgram.experienceLevel !== '-'
      ? cachedProfile.trainingProgram.experienceLevel
      : ''
  );
  const [frequency, setFrequency] = useState(() =>
    cachedProfile?.trainingProgram.frequency && cachedProfile.trainingProgram.frequency !== '-'
      ? cachedProfile.trainingProgram.frequency
      : ''
  );
  const [avatarUri, setAvatarUri] = useState<string | null>(
    () => cachedProfile?.avatarUrl ?? profileService.getCachedAvatarUrl()
  );
  const [avatarBase64, setAvatarBase64] = useState<string | null>(null);
  const [isNewAvatar, setIsNewAvatar] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Modals for Goal, Experience, Frequency
  const [activePicker, setActivePicker] = useState<'goal' | 'experience' | 'frequency' | null>(null);

  const goalOptions = [
    'Build Muscle',
    'Increase Strength',
    'Lose Fat / Cut',
    'Endurance',
  ];

  const experienceOptions = [
    'Beginner (< 1 yr)',
    'Intermediate (1–3 yrs)',
    'Advanced (3–5 yrs)',
    'Athlete (5+ yrs)',
  ];

  const frequencyOptions = [
    '3 Days / Week',
    '4 Days / Week',
    '5 Days / Week',
    '6 Days / Week',
  ];

  useEffect(() => {
    (async () => {
      try {
        const p = await profileService.getProfile();
        if (p.fullName && p.fullName !== 'User') setFullName(p.fullName);
        if (p.username && p.username !== '@user') setUsername(p.username);
        if (p.homeGym?.name && p.homeGym.name !== 'No Gym Selected') setHomeGym(p.homeGym.name);
        if (p.bio) setBio(p.bio);
        if (p.gender) {
          setGender(p.gender.toLowerCase() === 'female' ? 'Female' : 'Male');
        }
        if (p.age && p.age > 0) setAge(String(p.age));
        if (p.vitals.heightCm > 0) setHeight(p.vitals.heightCm.toString());
        if (p.vitals.weightKg > 0) setWeight(p.vitals.weightKg.toString());
        if (p.trainingProgram.primaryObjective && p.trainingProgram.primaryObjective !== '-') {
          setGoal(p.trainingProgram.primaryObjective);
        }
        if (p.trainingProgram.experienceLevel && p.trainingProgram.experienceLevel !== '-') {
          setExperience(p.trainingProgram.experienceLevel);
        }
        if (p.trainingProgram.frequency && p.trainingProgram.frequency !== '-') {
          setFrequency(p.trainingProgram.frequency);
        }
        if (p.avatarUrl) {
          setAvatarUri(p.avatarUrl);
        }
      } catch (e) {
        console.warn('[EditProfile] Error loading profile:', e);
      }
    })();
  }, []);

  const compressAvatarImage = async (
    uri: string,
    fallbackBase64?: string | null
  ): Promise<{ uri: string; base64: string | null }> => {
    try {
      const manipulated = await manipulateAsync(
        uri,
        [{ resize: { width: 512 } }],
        {
          compress: 0.7,
          format: SaveFormat.JPEG,
          base64: true,
        }
      );
      return {
        uri: manipulated.uri || uri,
        base64: manipulated.base64 ?? fallbackBase64 ?? null,
      };
    } catch (err) {
      console.warn('[EditProfile] Image compression failed, using original:', err);
      return {
        uri,
        base64: fallbackBase64 ?? null,
      };
    }
  };

  const pickFromLibrary = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Izin Galeri Diperlukan',
          'Aktifkan izin akses galeri foto di pengaturan perangkat untuk memilih foto profil.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const compressed = await compressAvatarImage(asset.uri, asset.base64);
        setAvatarUri(compressed.uri);
        setAvatarBase64(compressed.base64);
        setIsNewAvatar(true);
      }
    } catch (e) {
      console.error('[EditProfile] Error picking image:', e);
    }
  };

  const captureFromCamera = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Izin Kamera Diperlukan',
          'Aktifkan izin kamera di pengaturan perangkat untuk mengambil foto profil langsung.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const compressed = await compressAvatarImage(asset.uri, asset.base64);
        setAvatarUri(compressed.uri);
        setAvatarBase64(compressed.base64);
        setIsNewAvatar(true);
      }
    } catch (e) {
      console.error('[EditProfile] Error capturing camera photo:', e);
      Alert.alert(
        'Kamera Tidak Tersedia',
        'Tidak dapat membuka kamera pada perangkat ini.'
      );
    }
  };

  const handlePickAvatar = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (Platform.OS === 'web') {
      pickFromLibrary();
      return;
    }

    Alert.alert('Foto Profil', 'Pilih sumber foto untuk profil kamu:', [
      {
        text: 'Ambil Foto (Kamera)',
        onPress: captureFromCamera,
      },
      {
        text: 'Pilih dari Galeri',
        onPress: pickFromLibrary,
      },
      {
        text: 'Batal',
        style: 'cancel',
      },
    ]);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      let finalAvatarPath: string | undefined = undefined;
      let resolvedAvatarUrl: string | null = avatarUri;

      // If user selected a new local file in this session, upload it to Supabase Storage 'avatars'
      if (isNewAvatar && avatarUri && (!avatarUri.startsWith('http') || avatarUri.startsWith('blob:'))) {
        const uploadRes = await profileService.uploadProfileAvatar(avatarUri, avatarBase64 ?? undefined);
        if (uploadRes.error || !uploadRes.path) {
          Alert.alert(
            'Upload Foto Gagal',
            uploadRes.error || 'Gagal menyimpan foto profil ke Supabase.'
          );
          setIsSaving(false);
          return;
        }
        finalAvatarPath = uploadRes.path;
        if (uploadRes.url) {
          resolvedAvatarUrl = uploadRes.url;
        }
      }

      const currentProfile = await profileService.getProfile();
      if (!currentProfile.id) {
        Alert.alert(
          'Login Diperlukan',
          'Silakan Sign In terlebih dahulu agar profil dan foto kamu tersimpan permanen di akun Gymnix.',
          [
            { text: 'Batal', style: 'cancel' },
            {
              text: 'Sign In',
              onPress: () => router.push('/(auth)/sign-in'),
            },
          ]
        );
        return;
      }

      const updated = await profileService.updateProfile({
        fullName,
        username,
        homeGym,
        bio,
        gender,
        age: parseInt(age, 10) || undefined,
        height: parseFloat(height) || undefined,
        weight: parseFloat(weight) || undefined,
        goal,
        experience,
        frequency,
        avatarPath: finalAvatarPath,
        avatarUrl: resolvedAvatarUrl,
      });

      if (!updated) {
        Alert.alert('Gagal Menyimpan', 'Terjadi kesalahan saat menyimpan perubahan profil ke database.');
        return;
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e: any) {
      console.error('[EditProfile] Save error:', e);
      Alert.alert('Gagal Menyimpan', e?.message || 'Terjadi kesalahan saat menyimpan profil.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-black">
      {/* 1. Top Header */}
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-[#18181A] bg-black">
        <View className="flex-row items-center gap-2.5">
          <TouchableOpacity
            onPress={() => router.back()}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            className="w-9 h-9 items-center justify-center">
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text className="text-white text-[17px] font-extrabold tracking-tight">
            Edit Profile
          </Text>
        </View>

        <TouchableOpacity
          onPress={handleSave}
          disabled={isSaving}
          activeOpacity={0.7}
          className="px-2 py-1">
          {isSaving ? (
            <ActivityIndicator size="small" color="#BE3144" />
          ) : (
            <Text className="text-[#BE3144] text-[15px] font-extrabold tracking-wide">
              Save
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 18,
            paddingBottom: insets.bottom + 40,
          }}
          className="flex-1">
          {/* Avatar Hub */}
          <View className="items-center py-2 mb-4">
            <View className="relative w-20 h-20 mb-2">
              <View
                className="w-full h-full rounded-full bg-[#141416] border-2 border-[#2E2E36] items-center justify-center overflow-hidden"
                style={{ borderRadius: 40 }}>
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={{ width: '100%', height: '100%', borderRadius: 40 }}
                    contentFit="cover"
                  />
                ) : (
                  <Text className="text-white text-2xl font-black">
                    {computeProfileInitials(fullName)}
                  </Text>
                )}
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handlePickAvatar}
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#BE3144] border-2 border-black items-center justify-center">
                <Ionicons name="camera" size={13} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handlePickAvatar}>
              <Text className="text-[#BE3144] text-xs font-bold">
                Edit Picture
              </Text>
            </TouchableOpacity>
          </View>

          {/* Section 1: Account & Bio */}
          <View className="mb-5">
            <Text className="text-[#71717A] text-[11px] font-extrabold tracking-wider uppercase mb-1.5 pl-1">
              ACCOUNT & BIO
            </Text>
            <View
              className="bg-[#121214] border border-[#1E1E22] rounded-2xl overflow-hidden"
              style={styles.cardBorder}>
              {/* Full Name */}
              <View className="flex-row items-center justify-between px-4 py-3 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold w-24">Full Name</Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Name"
                  placeholderTextColor="#52525B"
                  className="flex-1 text-[#D4D4D8] text-[13.5px] text-right p-0"
                  selectionColor="#BE3144"
                />
              </View>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Username */}
              <View className="flex-row items-center justify-between px-4 py-3 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold w-24">Username</Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  placeholder="@username"
                  placeholderTextColor="#52525B"
                  className="flex-1 text-[#D4D4D8] text-[13.5px] text-right p-0"
                  selectionColor="#BE3144"
                  autoCapitalize="none"
                />
              </View>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Home Gym */}
              <View className="flex-row items-center justify-between px-4 py-3 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold w-24">Home Gym</Text>
                <TextInput
                  value={homeGym}
                  onChangeText={setHomeGym}
                  placeholder="Gym name"
                  placeholderTextColor="#52525B"
                  className="flex-1 text-[#D4D4D8] text-[13.5px] text-right p-0"
                  selectionColor="#BE3144"
                />
              </View>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Bio */}
              <View className="px-4 py-3">
                <Text className="text-white text-[13.5px] font-semibold mb-1">Bio</Text>
                <TextInput
                  value={bio}
                  onChangeText={setBio}
                  placeholder="Describe your workout split and focus..."
                  placeholderTextColor="#52525B"
                  multiline
                  numberOfLines={2}
                  className="text-[#D4D4D8] text-xs leading-5 p-0"
                  selectionColor="#BE3144"
                />
              </View>
            </View>
          </View>

          {/* Section 2: Body Vitals */}
          <View className="mb-5">
            <Text className="text-[#71717A] text-[11px] font-extrabold tracking-wider uppercase mb-1.5 pl-1">
              BODY VITALS
            </Text>
            <View
              className="bg-[#121214] border border-[#1E1E22] rounded-2xl overflow-hidden"
              style={styles.cardBorder}>
              {/* Gender */}
              <View className="flex-row items-center justify-between px-4 py-2.5 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Gender</Text>
                <View className="flex-row bg-[#18181C] p-1 rounded-xl border border-[#26262B]">
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setGender('Male');
                    }}
                    className={`px-3 py-1 rounded-lg ${gender === 'Male' ? 'bg-[#BE3144]' : 'bg-transparent'}`}>
                    <Text className={`text-xs font-bold ${gender === 'Male' ? 'text-white' : 'text-[#71717A]'}`}>
                      Male
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setGender('Female');
                    }}
                    className={`px-3 py-1 rounded-lg ${gender === 'Female' ? 'bg-[#BE3144]' : 'bg-transparent'}`}>
                    <Text className={`text-xs font-bold ${gender === 'Female' ? 'text-white' : 'text-[#71717A]'}`}>
                      Female
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Age */}
              <View className="flex-row items-center justify-between px-4 py-3 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Age</Text>
                <View className="flex-row items-center gap-1.5">
                  <TextInput
                    value={age}
                    onChangeText={setAge}
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor="#52525B"
                    className="text-[#D4D4D8] text-[13.5px] text-right w-16 p-0"
                    style={styles.tabularNums}
                    selectionColor="#BE3144"
                  />
                  <Text className="text-[#71717A] text-xs font-semibold">yrs</Text>
                </View>
              </View>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Height */}
              <View className="flex-row items-center justify-between px-4 py-3 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Height</Text>
                <View className="flex-row items-center gap-1.5">
                  <TextInput
                    value={height}
                    onChangeText={setHeight}
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor="#52525B"
                    className="text-[#D4D4D8] text-[13.5px] text-right w-16 p-0"
                    style={styles.tabularNums}
                    selectionColor="#BE3144"
                  />
                  <Text className="text-[#71717A] text-xs font-semibold">cm</Text>
                </View>
              </View>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Weight */}
              <View className="flex-row items-center justify-between px-4 py-3 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Current Weight</Text>
                <View className="flex-row items-center gap-1.5">
                  <TextInput
                    value={weight}
                    onChangeText={setWeight}
                    keyboardType="decimal-pad"
                    placeholder="0.0"
                    placeholderTextColor="#52525B"
                    className="text-[#D4D4D8] text-[13.5px] text-right w-16 p-0"
                    style={styles.tabularNums}
                    selectionColor="#BE3144"
                  />
                  <Text className="text-[#71717A] text-xs font-semibold">kg</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Section 3: Training Setup */}
          <View className="mb-6">
            <Text className="text-[#71717A] text-[11px] font-extrabold tracking-wider uppercase mb-1.5 pl-1">
              TRAINING SETUP
            </Text>
            <View
              className="bg-[#121214] border border-[#1E1E22] rounded-2xl overflow-hidden"
              style={styles.cardBorder}>
              {/* Primary Goal */}
              <TouchableOpacity
                onPress={() => setActivePicker('goal')}
                activeOpacity={0.7}
                className="flex-row items-center justify-between px-4 py-3.5 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Primary Goal</Text>
                <View className="flex-row items-center gap-1.5">
                  <Text className="text-[#A1A1AA] text-xs font-medium">{goal}</Text>
                  <Ionicons name="chevron-forward" size={14} color="#71717A" />
                </View>
              </TouchableOpacity>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Experience */}
              <TouchableOpacity
                onPress={() => setActivePicker('experience')}
                activeOpacity={0.7}
                className="flex-row items-center justify-between px-4 py-3.5 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Experience</Text>
                <View className="flex-row items-center gap-1.5">
                  <Text className="text-[#A1A1AA] text-xs font-medium">{experience}</Text>
                  <Ionicons name="chevron-forward" size={14} color="#71717A" />
                </View>
              </TouchableOpacity>

              <View className="h-[1px] bg-[#1A1A1E] ml-4" />

              {/* Frequency */}
              <TouchableOpacity
                onPress={() => setActivePicker('frequency')}
                activeOpacity={0.7}
                className="flex-row items-center justify-between px-4 py-3.5 min-h-[48px]">
                <Text className="text-white text-[13.5px] font-semibold">Frequency</Text>
                <View className="flex-row items-center gap-1.5">
                  <Text className="text-[#A1A1AA] text-xs font-medium">{frequency}</Text>
                  <Ionicons name="chevron-forward" size={14} color="#71717A" />
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Options Picker Sheet */}
      {activePicker && (
        <View className="absolute inset-0 bg-black/70 justify-end z-50">
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            onPress={() => setActivePicker(null)}
          />
          <View className="bg-[#121214] border-t border-[#26262A] rounded-t-3xl p-5 pb-8">
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-white text-base font-bold capitalize">
                Select {activePicker}
              </Text>
              <TouchableOpacity onPress={() => setActivePicker(null)}>
                <Ionicons name="close-circle" size={22} color="#71717A" />
              </TouchableOpacity>
            </View>

            <View className="gap-2">
              {(activePicker === 'goal'
                ? goalOptions
                : activePicker === 'experience'
                ? experienceOptions
                : frequencyOptions
              ).map((opt) => {
                const isSelected =
                  activePicker === 'goal'
                    ? goal === opt
                    : activePicker === 'experience'
                    ? experience === opt
                    : frequency === opt;

                return (
                  <TouchableOpacity
                    key={opt}
                    activeOpacity={0.75}
                    onPress={() => {
                      Haptics.selectionAsync();
                      if (activePicker === 'goal') setGoal(opt);
                      if (activePicker === 'experience') setExperience(opt);
                      if (activePicker === 'frequency') setFrequency(opt);
                      setActivePicker(null);
                    }}
                    className={`p-3.5 rounded-xl border flex-row items-center justify-between ${
                      isSelected
                        ? 'bg-[#BE3144]/15 border-[#BE3144]'
                        : 'bg-[#18181B] border-[#27272A]'
                    }`}
                    style={styles.pillBorder}>
                    <Text className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-[#A1A1AA]'}`}>
                      {opt}
                    </Text>
                    {isSelected && (
                      <Ionicons name="checkmark-circle" size={18} color="#BE3144" />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  cardBorder: {
    borderCurve: 'continuous',
  },
  pillBorder: {
    borderCurve: 'continuous',
  },
  tabularNums: {
    fontVariant: ['tabular-nums'],
  },
});
