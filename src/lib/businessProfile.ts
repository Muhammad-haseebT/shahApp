export interface BusinessProfile {
  business_name: string;
  name_urdu: string;
  owner_name: string;
  phone_1: string;
  phone_2: string;
  address: string;
}

export const DEFAULT_BUSINESS_PROFILE: BusinessProfile = {
  business_name: 'Kazmi Eggs Traders',
  name_urdu: 'کاظمی ایگز ٹریڈرز',
  owner_name: 'Syed Asghar Ali Kazmi',
  phone_1: '03481512963',
  phone_2: '03005207035',
  address: 'Near Butt Restaurant, Mureed, Main Talagang Road, Chakwal',
};

const BUSINESS_PROFILE_KEY = 'egg_khata_business_profile';
let memoryProfile: BusinessProfile = { ...DEFAULT_BUSINESS_PROFILE };

export function getBusinessProfile(): BusinessProfile {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return { ...memoryProfile };
  }
  const raw = localStorage.getItem(BUSINESS_PROFILE_KEY);
  if (!raw) return { ...DEFAULT_BUSINESS_PROFILE };
  try {
    const parsed = JSON.parse(raw) as Partial<BusinessProfile>;
    return {
      business_name: parsed.business_name?.trim() || DEFAULT_BUSINESS_PROFILE.business_name,
      name_urdu: parsed.name_urdu?.trim() || DEFAULT_BUSINESS_PROFILE.name_urdu,
      owner_name: parsed.owner_name?.trim() || DEFAULT_BUSINESS_PROFILE.owner_name,
      phone_1: parsed.phone_1?.trim() || DEFAULT_BUSINESS_PROFILE.phone_1,
      phone_2: parsed.phone_2?.trim() || DEFAULT_BUSINESS_PROFILE.phone_2,
      address: parsed.address?.trim() || DEFAULT_BUSINESS_PROFILE.address,
    };
  } catch {
    return { ...DEFAULT_BUSINESS_PROFILE };
  }
}

export function setBusinessProfile(profile: BusinessProfile): void {
  const clean: BusinessProfile = {
    business_name: profile.business_name.trim() || DEFAULT_BUSINESS_PROFILE.business_name,
    name_urdu: profile.name_urdu.trim() || DEFAULT_BUSINESS_PROFILE.name_urdu,
    owner_name: profile.owner_name.trim() || DEFAULT_BUSINESS_PROFILE.owner_name,
    phone_1: profile.phone_1.trim(),
    phone_2: profile.phone_2.trim(),
    address: profile.address.trim() || DEFAULT_BUSINESS_PROFILE.address,
  };
  memoryProfile = clean;
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    localStorage.setItem(BUSINESS_PROFILE_KEY, JSON.stringify(clean));
  }
}

export function resetBusinessProfile(): void {
  memoryProfile = { ...DEFAULT_BUSINESS_PROFILE };
  if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
    localStorage.removeItem(BUSINESS_PROFILE_KEY);
  }
}
