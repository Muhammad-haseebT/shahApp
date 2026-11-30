import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../lib/constants';
import type { CurrentUser } from '../types/models';

const LOCAL_OWNER_USER: CurrentUser = {
  id: DEFAULT_USER_ID,
  business_id: DEFAULT_BUSINESS_ID,
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

/**
 * Single hook returning the active user.
 * In Phase 1, returns the hardcoded local owner ("Owner").
 * In Phase 2, will read from Supabase Auth session.
 */
export function useCurrentUser(): CurrentUser {
  return LOCAL_OWNER_USER;
}
