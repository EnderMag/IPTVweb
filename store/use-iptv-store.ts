"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createIPTVProvider } from "@/lib/iptv/provider-factory";
import type {
  AccountInfo,
  AppTab,
  Category,
  Channel,
  SeriesItem,
  StreamFormat,
  StreamMode,
  VodItem,
  ProviderCredentials,
} from "@/lib/iptv/types";

export interface PlaybackItem {
  kind: "live" | "vod" | "series" | "replay";
  id: string;
  title: string;
  subtitle?: string;
  isLive: boolean;
  containerExtension?: string;
  cmd?: string;
  seriesNum?: number;
  replayMeta?: {
    streamId: string;
    startTimestamp: number;
    durationMinutes: number;
  };
}

interface IPTVState {
  // Persisted state
  credentials: ProviderCredentials | null;
  rememberCredentials: boolean;
  favorites: string[];
  streamMode: StreamMode;
  streamFormat: StreamFormat;
  autoTranscodeAudio: boolean;
  ffmpegWorkerUrl: string;

  // Session state
  activeTab: AppTab;
  accountInfo: AccountInfo | null;

  // Live TV
  categories: Category[];
  channels: Channel[];
  selectedCategoryId: string;
  selectedChannel: Channel | null;

  // VOD (Films)
  vodCategories: Category[];
  vodItems: VodItem[];
  selectedVodCategoryId: string;
  vodLoaded: boolean;
  isLoadingVod: boolean;

  // Series
  seriesCategories: Category[];
  seriesItems: SeriesItem[];
  selectedSeriesCategoryId: string;
  seriesLoaded: boolean;
  isLoadingSeries: boolean;

  // Active playback (VOD / Series / Replay)
  activePlayback: PlaybackItem | null;

  searchQuery: string;
  isLoading: boolean;
  error: string | null;
  hasHydrated: boolean;

  // Actions
  setHasHydrated: (value: boolean) => void;
  setActiveTab: (tab: AppTab) => void;
  login: (credentials: ProviderCredentials, remember: boolean) => Promise<void>;
  restoreSession: () => Promise<void>;
  logout: () => void;
  selectCategory: (categoryId: string) => void;
  selectChannel: (channel: Channel | null) => void;
  selectVodCategory: (categoryId: string) => void;
  selectSeriesCategory: (categoryId: string) => void;
  loadVod: () => Promise<void>;
  loadSeries: () => Promise<void>;
  setActivePlayback: (item: PlaybackItem | null) => void;
  toggleFavorite: (channelId: string) => void;
  setSearchQuery: (query: string) => void;
  setStreamMode: (mode: StreamMode) => void;
  setStreamFormat: (format: StreamFormat) => void;
  setAutoTranscodeAudio: (enabled: boolean) => void;
  setFfmpegWorkerUrl: (url: string) => void;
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
      autoTranscodeAudio: true,
      ffmpegWorkerUrl: "",

      activeTab: "live",
      accountInfo: null,

      categories: [],
      channels: [],
      selectedCategoryId: "all",
      selectedChannel: null,

      vodCategories: [],
      vodItems: [],
      selectedVodCategoryId: "all",
      vodLoaded: false,
      isLoadingVod: false,

      seriesCategories: [],
      seriesItems: [],
      selectedSeriesCategoryId: "all",
      seriesLoaded: false,
      isLoadingSeries: false,

      activePlayback: null,

      searchQuery: "",
      isLoading: false,
      error: null,
      hasHydrated: false,

      setHasHydrated: (value) => set({ hasHydrated: value }),

      setActiveTab: (tab) => {
        set({ activeTab: tab, searchQuery: "" });
        if (tab === "vod" && !get().vodLoaded) {
          get().loadVod();
        }
        if (tab === "series" && !get().seriesLoaded) {
          get().loadSeries();
        }
      },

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
            vodCategories: [],
            vodItems: [],
            vodLoaded: false,
            seriesCategories: [],
            seriesItems: [],
            seriesLoaded: false,
            activePlayback: null,
            activeTab: "live",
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
          vodCategories: [],
          vodItems: [],
          vodLoaded: false,
          seriesCategories: [],
          seriesItems: [],
          seriesLoaded: false,
          activePlayback: null,
          activeTab: "live",
          searchQuery: "",
          error: null,
        });
      },

      selectCategory: (categoryId) => {
        set({ selectedCategoryId: categoryId });
        const { credentials, channels } = get();
        if (
          credentials?.provider === "stalker" &&
          categoryId !== "all" &&
          categoryId !== "favorites"
        ) {
          const hasAny = channels.some((c) => c.categoryId === categoryId);
          if (!hasAny) {
            const provider = createIPTVProvider(credentials);
            provider
              .getLiveChannels(categoryId)
              .then((fetched) => {
                if (!fetched.length) return;
                set((state) => {
                  const existingIds = new Set(state.channels.map((c) => c.id));
                  const merged = [
                    ...state.channels,
                    ...fetched.filter((c) => !existingIds.has(c.id)),
                  ];
                  return { channels: merged };
                });
              })
              .catch(() => {});
          }
        }
      },

      selectChannel: (channel) =>
        set({
          selectedChannel: channel,
          activePlayback: channel
            ? {
                kind: "live",
                id: channel.id,
                title: channel.name,
                isLive: true,
                cmd: channel.cmd,
              }
            : null,
        }),

      selectVodCategory: (categoryId) => {
        set({ selectedVodCategoryId: categoryId });
        const { credentials, vodItems } = get();
        if (credentials?.provider === "stalker" && categoryId !== "all") {
          const hasAny = vodItems.some((v) => v.categoryId === categoryId);
          if (!hasAny) {
            set({ isLoadingVod: true });
            const provider = createIPTVProvider(credentials);
            provider
              .getVodStreams(categoryId)
              .then((fetched) => {
                set((state) => {
                  const existingIds = new Set(state.vodItems.map((v) => v.id));
                  const merged = [
                    ...state.vodItems,
                    ...fetched.filter((v) => !existingIds.has(v.id)),
                  ];
                  return { vodItems: merged, isLoadingVod: false };
                });
              })
              .catch(() => set({ isLoadingVod: false }));
          }
        }
      },

      selectSeriesCategory: (categoryId) => {
        set({ selectedSeriesCategoryId: categoryId });
        const { credentials, seriesItems } = get();
        if (credentials?.provider === "stalker" && categoryId !== "all") {
          const hasAny = seriesItems.some((s) => s.categoryId === categoryId);
          if (!hasAny) {
            set({ isLoadingSeries: true });
            const provider = createIPTVProvider(credentials);
            provider
              .getSeries(categoryId)
              .then((fetched) => {
                set((state) => {
                  const existingIds = new Set(
                    state.seriesItems.map((s) => s.id)
                  );
                  const merged = [
                    ...state.seriesItems,
                    ...fetched.filter((s) => !existingIds.has(s.id)),
                  ];
                  return { seriesItems: merged, isLoadingSeries: false };
                });
              })
              .catch(() => set({ isLoadingSeries: false }));
          }
        }
      },

      loadVod: async () => {
        const { credentials, isLoadingVod, vodLoaded } = get();
        if (!credentials || isLoadingVod || vodLoaded) return;

        set({ isLoadingVod: true });
        try {
          const provider = createIPTVProvider(credentials);
          const [vodCategories, vodItems] = await Promise.all([
            provider.getVodCategories(),
            provider.getVodStreams(),
          ]);
          set({
            vodCategories,
            vodItems,
            vodLoaded: true,
            isLoadingVod: false,
          });
        } catch {
          set({ isLoadingVod: false });
        }
      },

      loadSeries: async () => {
        const { credentials, isLoadingSeries, seriesLoaded } = get();
        if (!credentials || isLoadingSeries || seriesLoaded) return;

        set({ isLoadingSeries: true });
        try {
          const provider = createIPTVProvider(credentials);
          const [seriesCategories, seriesItems] = await Promise.all([
            provider.getSeriesCategories(),
            provider.getSeries(),
          ]);
          set({
            seriesCategories,
            seriesItems,
            seriesLoaded: true,
            isLoadingSeries: false,
          });
        } catch {
          set({ isLoadingSeries: false });
        }
      },

      setActivePlayback: (item) => set({ activePlayback: item }),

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

      setAutoTranscodeAudio: (enabled) => set({ autoTranscodeAudio: enabled }),

      setFfmpegWorkerUrl: (url) => set({ ffmpegWorkerUrl: url }),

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
        autoTranscodeAudio: state.autoTranscodeAudio,
        ffmpegWorkerUrl: state.ffmpegWorkerUrl,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
