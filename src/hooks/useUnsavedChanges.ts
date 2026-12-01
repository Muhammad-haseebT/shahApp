import { useEffect, useRef } from 'react';

const dirtyRegistry = new Set<symbol>();

export function hasUnsavedChanges(): boolean {
  return dirtyRegistry.size > 0;
}

export function resetUnsavedChangesRegistry(): void {
  dirtyRegistry.clear();
}

/**
 * Registers a screen/component as having unsaved changes while `isDirty` is true.
 * Used by PwaUpdatePrompt to prevent reloading while a user is mid-entry.
 */
export function useUnsavedChanges(isDirty: boolean): void {
  const tokenRef = useRef<symbol | null>(null);
  if (!tokenRef.current) {
    tokenRef.current = Symbol('unsaved');
  }

  useEffect(() => {
    const token = tokenRef.current!;
    if (isDirty) {
      dirtyRegistry.add(token);
    } else {
      dirtyRegistry.delete(token);
    }
    return () => {
      dirtyRegistry.delete(token);
    };
  }, [isDirty]);
}
