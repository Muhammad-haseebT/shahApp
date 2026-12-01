import { getStoredAuthMeta } from '../lib/authSession';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../lib/constants';
import { getBusinessProfile } from '../lib/businessProfile';
import type { CurrentUser } from '../types/models';

export function useCurrentUser(): CurrentUser {
  const profile = getBusinessProfile();
  const auth = getStoredAuthMeta();
  return {
    id: auth?.userId ?? DEFAULT_USER_ID,
    business_id: auth?.businessId ?? DEFAULT_BUSINESS_ID,
    name: profile.owner_name,
    business_name: profile.business_name,
    role: auth?.role ?? 'owner',
  };
}
