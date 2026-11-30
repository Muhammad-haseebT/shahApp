import { create } from 'zustand';

const AUTH_STORAGE_KEY = 'khata_is_logged_in';

function readStoredLogin(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(AUTH_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredLogin(loggedIn: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (loggedIn) {
      localStorage.setItem(AUTH_STORAGE_KEY, 'true');
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

interface UIState {
  isLoggedIn: boolean;
  toastMessage: string | null;
  setLoggedIn: (loggedIn: boolean) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  isLoggedIn: readStoredLogin(),
  toastMessage: null,
  setLoggedIn: (isLoggedIn) => {
    writeStoredLogin(isLoggedIn);
    set({ isLoggedIn });
  },
  showToast: (toastMessage) => {
    set({ toastMessage });
    setTimeout(() => {
      set((state) => (state.toastMessage === toastMessage ? { toastMessage: null } : state));
    }, 2800);
  },
  clearToast: () => set({ toastMessage: null }),
}));
