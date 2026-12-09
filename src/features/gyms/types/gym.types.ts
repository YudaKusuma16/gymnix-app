export interface GymFacility {
  id: string;
  icon: string;
  iconType: 'ionicons' | 'material';
  description: string;
}

export interface GymItem {
  id: string;
  name: string;
  distance: string;
  distanceMeters?: number;
  badge: string;
  tags: string[];
  address: string;
  formattedAddress: string;
  locality?: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  tel?: string;
  website?: string;
  mapImageUrl?: string;
  facilities?: GymFacility[];
  openHours?: string;
}
