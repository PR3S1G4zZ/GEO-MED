import { create } from 'zustand';
import type { UserProfile } from '../types/establishment';
import { SESSION_EXPIRED_MESSAGE, isTokenExpired } from '../utils/session';

export type MobileSheetSnap = 'peek' | 'half' | 'full';
export type AppViewMode = 'explore' | 'admin';

export interface AuthSession {
  token: string;
  user: UserProfile;
}

export interface MapCenterTarget {
  lat: number;
  lng: number;
  zoom?: number;
  nonce: number;
}

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
}

interface AppState {
  viewMode: AppViewMode;
  selectedId: string | null;
  hoveredId: string | null;
  searchQuery: string;
  comunaFilter: string;
  barrioFilter: string;
  veredaFilter: string;
  sidebarOpen: boolean;
  mobileSheetSnap: MobileSheetSnap;
  createModalOpen: boolean;
  syncDrawerOpen: boolean;
  loginModalOpen: boolean;
  passwordModalOpen: boolean;
  isOnline: boolean;
  mapCenterTarget: MapCenterTarget | null;
  userLocation: UserLocation | null;
  authSession: AuthSession | null;
  authNotice: string | null;
  demoModeEnabled: boolean;

  setViewMode: (mode: AppViewMode) => void;
  selectEstablishment: (id: string | null, centerCoords?: { lat: number; lng: number; zoom?: number }) => void;
  setHoveredId: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  setComunaFilter: (codigo: string) => void;
  setBarrioFilter: (codigo: string) => void;
  setVeredaFilter: (codigo: string) => void;
  clearFilters: () => void;
  setSidebarOpen: (open: boolean) => void;
  setMobileSheetSnap: (snap: MobileSheetSnap) => void;
  setCreateModalOpen: (open: boolean) => void;
  setSyncDrawerOpen: (open: boolean) => void;
  setLoginModalOpen: (open: boolean) => void;
  setPasswordModalOpen: (open: boolean) => void;
  logout: () => void;
  // Pass the token that failed so a late 401 cannot close a session started afterwards.
  expireSession: (message?: string, failedToken?: string) => void;
  clearAuthNotice: () => void;
  setIsOnline: (online: boolean) => void;
  centerMap: (lat: number, lng: number, zoom?: number) => void;
  setUserLocation: (loc: UserLocation | null) => void;
  setAuthSession: (session: AuthSession | null) => void;
  setDemoModeEnabled: (enabled: boolean) => void;
}

function loadStoredSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem('geo_auth_session');
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

function initialAuthState(): { authSession: AuthSession | null; authNotice: string | null } {
  if (typeof window === 'undefined') return { authSession: null, authNotice: null };
  const stored = loadStoredSession();
  if (stored && isTokenExpired(stored.token)) {
    try {
      window.localStorage.removeItem('geo_auth_session');
    } catch {
      // ignore storage errors
    }
    return { authSession: null, authNotice: SESSION_EXPIRED_MESSAGE };
  }
  return { authSession: stored, authNotice: null };
}

const initialAuth = initialAuthState();

export const useAppStore = create<AppState>((set, get) => ({
  viewMode: 'explore',
  selectedId: null,
  hoveredId: null,
  searchQuery: '',
  comunaFilter: '',
  barrioFilter: '',
  veredaFilter: '',
  sidebarOpen: true,
  mobileSheetSnap: 'peek',
  createModalOpen: false,
  syncDrawerOpen: false,
  loginModalOpen: Boolean(initialAuth.authNotice),
  passwordModalOpen: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  mapCenterTarget: null,
  userLocation: null,
  authSession: initialAuth.authSession,
  authNotice: initialAuth.authNotice,
  demoModeEnabled: import.meta.env.VITE_DEMO_MODE === 'true',

  setViewMode: (viewMode) => set({ viewMode }),
  selectEstablishment: (selectedId, centerCoords) =>
    set((state) => ({
      selectedId,
      mobileSheetSnap: selectedId ? 'half' : state.selectedId ? 'peek' : state.mobileSheetSnap,
      mapCenterTarget: centerCoords
        ? {
            lat: centerCoords.lat,
            lng: centerCoords.lng,
            zoom: centerCoords.zoom ?? 17,
            nonce: Date.now() + Math.random(),
          }
        : state.mapCenterTarget,
    })),
  setHoveredId: (hoveredId) => set({ hoveredId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setComunaFilter: (comunaFilter) => set({ comunaFilter, barrioFilter: '', veredaFilter: '', selectedId: null, mapCenterTarget: null }),
  setBarrioFilter: (barrioFilter) => set({ barrioFilter, veredaFilter: '' }),
  setVeredaFilter: (veredaFilter) => set({ veredaFilter, barrioFilter: '', selectedId: null, mapCenterTarget: null }),
  clearFilters: () => set({ searchQuery: '', comunaFilter: '', barrioFilter: '', veredaFilter: '' }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setMobileSheetSnap: (mobileSheetSnap) => set({ mobileSheetSnap }),
  setCreateModalOpen: (createModalOpen) => set({ createModalOpen }),
  setSyncDrawerOpen: (syncDrawerOpen) => set({ syncDrawerOpen }),
  setLoginModalOpen: (loginModalOpen) => set({ loginModalOpen }),
  setPasswordModalOpen: (passwordModalOpen) => set({ passwordModalOpen }),
  logout: () => {
    try {
      window.localStorage.removeItem('geo_auth_session');
    } catch {
      // ignore storage errors
    }
    set({ authSession: null, authNotice: null, viewMode: 'explore', passwordModalOpen: false });
  },
  expireSession: (message = SESSION_EXPIRED_MESSAGE, failedToken) => {
    const current = get().authSession;
    if (failedToken && current?.token !== failedToken) return;
    try {
      window.localStorage.removeItem('geo_auth_session');
    } catch {
      // ignore storage errors
    }
    set({
      authSession: null,
      authNotice: message,
      loginModalOpen: true,
      viewMode: 'explore',
      passwordModalOpen: false,
    });
  },
  clearAuthNotice: () => set({ authNotice: null }),
  setIsOnline: (isOnline) => set({ isOnline }),
  centerMap: (lat, lng, zoom = 16) =>
    set({
      mapCenterTarget: { lat, lng, zoom, nonce: Date.now() + Math.random() },
    }),
  setUserLocation: (userLocation) => set({ userLocation }),
  setAuthSession: (authSession) => {
    try {
      if (authSession) {
        window.localStorage.setItem('geo_auth_session', JSON.stringify(authSession));
      } else {
        window.localStorage.removeItem('geo_auth_session');
      }
    } catch {
      // ignore storage quota errors
    }
    set({ authSession, ...(authSession ? { authNotice: null } : {}) });
  },
  setDemoModeEnabled: (demoModeEnabled) => set({ demoModeEnabled }),
}));
