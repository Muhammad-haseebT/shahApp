import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../lib/constants';
import { getBusinessProfile } from '../lib/businessProfile';
import type { CurrentUser } from '../types/models';

export function useCurrentUser(): CurrentUser {
  const profile = getBusinessProfile();
  return {
    id: DEFAULT_USER_ID,
    business_id: DEFAULT_BUSINESS_ID,
    name: profile.owner_name,
    business_name: profile.business_name,
    role: 'owner',
  };
}
