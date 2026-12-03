// NOTE: Client-side permission checks are for UX only; Supabase RLS is the real security boundary.
import type { CurrentUser } from '../types/models';

export type Permission =
  | 'product:create'
  | 'product:update'
  | 'product:delete'
  | 'stock:adjust'
  | 'customer:create'
  | 'customer:update'
  | 'customer:delete'
  | 'supplier:create'
  | 'supplier:update'
  | 'supplier:delete'
  | 'sale:create'
  | 'sale:update'
  | 'sale:delete'
  | 'purchase:create'
  | 'purchase:update'
  | 'purchase:delete'
  | 'payment:create'
  | 'payment:delete'
  | 'expense:create'
  | 'expense:update'
  | 'expense:delete'
  | 'settings:manage';

/**
 * Future-proofing permission check.
 * In Phase 1 (single local owner), always returns true.
 * Later, will inspect user.role and role.permissions from Supabase.
 */
export function can(_user: CurrentUser | null | undefined, _permission: Permission): boolean {
  return true;
}
