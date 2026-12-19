"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createIPTVProvider } from "@/lib/iptv/provider-factory";
import type {
  AccountInfo,
  Category,
  Channel,
  StreamFormat,
  StreamMode,
  XtreamCredentials,
} from "@/lib/iptv/types";

interface IPTVState {
  // Persisted state
  credentials: XtreamCredentials | null;
  rememberCredentials: boolean;
  favorites: string[];
  streamMode: StreamMode;
  streamFormat: StreamFormat;

  // Session state
  accountInfo: AccountInfo | null;
  categories: Category[];
  channels: Channel[];
  selectedCategoryId: string;
  selectedChannel: Channel | null;
  searchQuery: string;
  isLoading: boolean;
  isLoadingChannels: boolean;
  error: string | null;
  hasHydrated: boolean;

  // Actions
  setHasHydrated: (value: boolean) => void;
  login: (credentials: XtreamCredentials, remember: boolean) => Promise<void>;
  restoreSession: () => Promise<void>;
  logout: () => void;
  selectCategory: (categoryId: string) => void;
  selectChannel: (channel: Channel | null) => void;
  toggleFavorite: (channelId: string) => void;
  setSearchQuery: (query: string) => void;
  setStreamMode: (mode: StreamMode) => void;
  setStreamFormat: (format: StreamFormat) => void;
  clearError: () => void;
}

export const useIPTVStore = create<IPTVState>()(
  persist(
    (set, get) => ({
      credentials: null,
      rememberCredentials: true,
      favorites: [],
      streamMode: "proxy",
      streamFormat: "m3u8",

      accountInfo: null,
      categories: [],
      channels: [],
      selectedCategoryId: "all",
      selectedChannel: null,
      searchQuery: "",
      isLoading: false,
      isLoadingChannels: false,
      error: null,
      hasHydrated: false,

      setHasHydrated: (value) => set({ hasHydrated: value }),

      login: async (credentials, remember) => {
        set({ isLoading: true, error: null });
        try {
          const provider = createIPTVProvider(credentials);
          const accountInfo = await provider.authenticate();
          const [categories, channels] = await Promise.all([
            provider.getLiveCategories(),
            provider.getLiveChannels(),
          ]);

          set({
            credentials,
            rememberCredentials: remember,
            accountInfo,
            categories,
            channels,
            selectedCategoryId: "all",
            selectedChannel: null,
            searchQuery: "",
            isLoading: false,
            error: null,
          });
        } catch (err) {
          set({
            isLoading: false,
            error:
              err instanceof Error
                ? err.message
                : "Impossible de se connecter au serveur IPTV.",
          });
          throw err;
        }
      },

      restoreSession: async () => {
        const { credentials, accountInfo, isLoading } = get();
        if (!credentials || accountInfo || isLoading) return;

        set({ isLoading: true, error: null });
        try {
          const provider = createIPTVProvider(credentials);
          const info = await provider.authenticate();
          const [categories, channels] = await Promise.all([
            provider.getLiveCategories(),
            provider.getLiveChannels(),
          ]);
          set({
            accountInfo: info,
            categories,
            channels,
            isLoading: false,
          });
        } catch (err) {
          set({
            isLoading: false,
            error:
              err instanceof Error
                ? err.message
                : "Session expirée. Veuillez vous reconnecter.",
          });
        }
      },

      logout: () => {
        set({
          credentials: null,
          accountInfo: null,
          categories: [],
          channels: [],
          selectedCategoryId: "all",
          selectedChannel: null,
          searchQuery: "",
          error: null,
        });
      },

      selectCategory: (categoryId) => {
        set({ selectedCategoryId: categoryId });
      },

      selectChannel: (channel) => {
        set({ selectedChannel: channel });
      },

      toggleFavorite: (channelId) => {
        set((state) => {
          const exists = state.favorites.includes(channelId);
          return {
            favorites: exists
              ? state.favorites.filter((id) => id !== channelId)
              : [...state.favorites, channelId],
          };
        });
      },

      setSearchQuery: (query) => set({ searchQuery: query }),

      setStreamMode: (mode) => set({ streamMode: mode }),

      setStreamFormat: (format) => set({ streamFormat: format }),

      clearError: () => set({ error: null }),
    }),
    {
      name: "iptv-web-storage",
      partialize: (state) => ({
        credentials: state.rememberCredentials ? state.credentials : null,
        rememberCredentials: state.rememberCredentials,
        favorites: state.favorites,
        streamMode: state.streamMode,
        streamFormat: state.streamFormat,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
