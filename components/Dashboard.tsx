"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Tv,
  Film,
  Clapperboard,
  CalendarClock,
  History,
  LogOut,
  Search,
  Star,
  Layers,
  Menu,
  X,
  UserCheck,
  Clock,
  Users,
} from "lucide-react";
import { useIPTVStore } from "@/store/use-iptv-store";
import { createIPTVProvider } from "@/lib/iptv/provider-factory";
import type { AppTab } from "@/lib/iptv/types";
import { VideoPlayer } from "./VideoPlayer";
import { VodView } from "./VodView";
import { SeriesView } from "./SeriesView";
import { EpgView } from "./EpgView";
import { ReplayView } from "./ReplayView";
import { MediaPoster } from "./MediaPoster";

function formatExpDate(expDate: number | null): string {
  if (!expDate) return "Illimitée";
  return new Date(expDate * 1000).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const NAV_TABS: Array<{
  id: AppTab;
  label: string;
  icon: typeof Tv;
}> = [
  { id: "live", label: "Live TV", icon: Tv },
  { id: "vod", label: "Films (VOD)", icon: Film },
  { id: "series", label: "Séries", icon: Clapperboard },
  { id: "epg", label: "EPG", icon: CalendarClock },
  { id: "replay", label: "Replay", icon: History },
];

export function Dashboard() {
  const {
    credentials,
    accountInfo,
    activeTab,
    categories,
    channels,
    favorites,
    selectedCategoryId,
    selectedChannel,
    activePlayback,
    searchQuery,
    streamMode,
    streamFormat,
    setActiveTab,
    selectCategory,
    selectChannel,
    setActivePlayback,
    toggleFavorite,
    setSearchQuery,
    setStreamMode,
    setStreamFormat,
    logout,
  } = useIPTVStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const provider = useMemo(
    () => (credentials ? createIPTVProvider(credentials) : null),
    [credentials]
  );

  const [stalkerLiveUrls, setStalkerLiveUrls] = useState<{
    directUrl: string | null;
    resolving: boolean;
    error: string | null;
  }>({ directUrl: null, resolving: false, error: null });

  const [stalkerOverlayUrls, setStalkerOverlayUrls] = useState<{
    directUrl: string | null;
    resolving: boolean;
    error: string | null;
  }>({ directUrl: null, resolving: false, error: null });

  const filteredChannels = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return channels.filter((ch) => {
      if (selectedCategoryId === "favorites") {
        if (!favorites.includes(ch.id)) return false;
      } else if (
        selectedCategoryId !== "all" &&
        ch.categoryId !== selectedCategoryId
      ) {
        return false;
      }

      if (query && !ch.name.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });
  }, [channels, favorites, selectedCategoryId, searchQuery]);

  // Resolve Live TV stream URLs (sync for Xtream, async create_link for Stalker)
  useEffect(() => {
    if (!provider || !selectedChannel || !provider.resolveStreamUrl) {
      setStalkerLiveUrls({ directUrl: null, resolving: false, error: null });
      return;
    }

    let cancelled = false;
    const cmd = selectedChannel.cmd || selectedChannel.id;
    setStalkerLiveUrls({ directUrl: null, resolving: true, error: null });

    provider
      .resolveStreamUrl("live", cmd, "direct", { format: streamFormat })
      .then((directUrl) => {
        if (cancelled) return;
        setStalkerLiveUrls({ directUrl, resolving: false, error: null });
        const detectedFormat = directUrl.toLowerCase().includes("m3u8")
          ? "m3u8"
          : "ts";
        if (detectedFormat !== streamFormat) {
          setStreamFormat(detectedFormat);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStalkerLiveUrls({
            directUrl: null,
            resolving: false,
            error:
              err instanceof Error
                ? err.message
                : "Impossible de résoudre le flux Stalker (create_link).",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [provider, selectedChannel]);

  const { streamUrl, directStreamUrl } = useMemo(() => {
    if (!provider || !selectedChannel) {
      return { streamUrl: null, directStreamUrl: null };
    }
    if (provider.resolveStreamUrl) {
      const direct = stalkerLiveUrls.directUrl;
      if (!direct) return { streamUrl: null, directStreamUrl: null };
      return {
        streamUrl:
          streamMode === "direct"
            ? direct
            : `/api/stream?url=${encodeURIComponent(direct)}`,
        directStreamUrl: direct,
      };
    }
    return {
      streamUrl: provider.buildStreamUrl(
        selectedChannel.id,
        streamFormat,
        streamMode
      ),
      directStreamUrl: provider.buildStreamUrl(
        selectedChannel.id,
        streamFormat,
        "direct"
      ),
    };
  }, [provider, selectedChannel, streamFormat, streamMode, stalkerLiveUrls.directUrl]);

  // Resolve Overlay playback URLs (VOD / Series / Replay)
  useEffect(() => {
    if (
      !provider ||
      !activePlayback ||
      activePlayback.kind === "live" ||
      !provider.resolveStreamUrl
    ) {
      setStalkerOverlayUrls({ directUrl: null, resolving: false, error: null });
      return;
    }

    let cancelled = false;
    const kind = activePlayback.kind === "replay" ? "live" : activePlayback.kind;
    const cmd = activePlayback.cmd || activePlayback.id;
    setStalkerOverlayUrls({ directUrl: null, resolving: true, error: null });

    provider
      .resolveStreamUrl(kind, cmd, "direct", {
        containerExtension: activePlayback.containerExtension,
        seriesNum: activePlayback.seriesNum,
      })
      .then((directUrl) => {
        if (cancelled) return;
        setStalkerOverlayUrls({ directUrl, resolving: false, error: null });
      })
      .catch((err) => {
        if (!cancelled) {
          setStalkerOverlayUrls({
            directUrl: null,
            resolving: false,
            error:
              err instanceof Error
                ? err.message
                : "Impossible de résoudre le flux Stalker (create_link).",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [provider, activePlayback]);

  const overlayPlaybackUrls = useMemo(() => {
    if (!provider || !activePlayback || activePlayback.kind === "live") {
      return { url: null, directUrl: null, isNativeVideo: false };
    }

    if (provider.resolveStreamUrl) {
      const direct = stalkerOverlayUrls.directUrl;
      if (!direct) return { url: null, directUrl: null, isNativeVideo: false };
      const isHls = direct.toLowerCase().includes(".m3u8");
      return {
        url:
          streamMode === "direct"
            ? direct
            : `/api/stream?url=${encodeURIComponent(direct)}`,
        directUrl: direct,
        isNativeVideo: !isHls,
      };
    }

    if (activePlayback.kind === "vod") {
      const ext = activePlayback.containerExtension || "mp4";
      return {
        url: provider.buildVodUrl(activePlayback.id, ext, streamMode),
        directUrl: provider.buildVodUrl(activePlayback.id, ext, "direct"),
        isNativeVideo: ext.toLowerCase() !== "m3u8",
      };
    }

    if (activePlayback.kind === "series") {
      const ext = activePlayback.containerExtension || "mp4";
      return {
        url: provider.buildSeriesEpisodeUrl(activePlayback.id, ext, streamMode),
        directUrl: provider.buildSeriesEpisodeUrl(
          activePlayback.id,
          ext,
          "direct"
        ),
        isNativeVideo: ext.toLowerCase() !== "m3u8",
      };
    }

    if (activePlayback.kind === "replay" && activePlayback.replayMeta) {
      const { streamId, startTimestamp, durationMinutes } =
        activePlayback.replayMeta;
      return {
        url: provider.buildCatchupUrl(
          streamId,
          startTimestamp,
          durationMinutes,
          streamFormat,
          streamMode
        ),
        directUrl: provider.buildCatchupUrl(
          streamId,
          startTimestamp,
          durationMinutes,
          streamFormat,
          "direct"
        ),
        isNativeVideo: false,
      };
    }

    return { url: null, directUrl: null, isNativeVideo: false };
  }, [provider, activePlayback, streamFormat, streamMode, stalkerOverlayUrls]);

  const isStatusActive = accountInfo?.status?.toLowerCase() === "active";
  const showOverlayPlayer = Boolean(
    activePlayback && activePlayback.kind !== "live"
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Header */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-zinc-800/80 bg-zinc-900/70 px-4 py-3 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-3">
          {activeTab === "live" && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 lg:hidden"
              aria-label="Menu catégories"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          )}

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/20">
              <Tv className="h-5 w-5 text-white" />
            </div>
            <span className="hidden text-base font-bold tracking-tight text-white sm:inline">
              StreamPulse
            </span>
          </div>

          {/* Main Navigation Tabs */}
          <nav className="ml-2 flex items-center gap-1 overflow-x-auto">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/40"
                      : "text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account Info & Logout */}
        <div className="flex shrink-0 items-center gap-3">
          {accountInfo && (
            <div className="hidden items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-xs xl:flex">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                <UserCheck className="h-3.5 w-3.5 text-indigo-400" />
                {accountInfo.username}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isStatusActive
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-amber-500/15 text-amber-400"
                }`}
              >
                {accountInfo.status}
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-400">
                <Clock className="h-3.5 w-3.5 text-zinc-500" />
                Exp: {formatExpDate(accountInfo.expDate)}
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-400">
                <Users className="h-3.5 w-3.5 text-zinc-500" />
                {accountInfo.activeCons}/{accountInfo.maxCons}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Déconnexion</span>
          </button>
        </div>
      </header>

      {/* Active Tab Content */}
      {activeTab === "vod" && <VodView />}
      {activeTab === "series" && <SeriesView />}
      {activeTab === "epg" && <EpgView />}
      {activeTab === "replay" && <ReplayView />}

      {activeTab === "live" && (
        <div className="relative flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Categories Sidebar */}
          <aside
            className={`${
              mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
            } absolute inset-y-0 left-0 z-30 flex w-64 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-900/95 backdrop-blur-xl transition-transform duration-200 lg:static lg:translate-x-0 lg:bg-zinc-900/40`}
          >
            <div className="border-b border-zinc-800/70 px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Catégories Live TV
              </h2>
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
              <button
                type="button"
                onClick={() => {
                  selectCategory("all");
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                  selectedCategoryId === "all"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-zinc-300 hover:bg-zinc-800/70"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Layers className="h-3.5 w-3.5 shrink-0" />
                  Toutes les chaînes
                </span>
                <span className="text-[11px] opacity-75">
                  {channels.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  selectCategory("favorites");
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                  selectedCategoryId === "favorites"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-zinc-300 hover:bg-zinc-800/70"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Star className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  Favoris
                </span>
                <span className="text-[11px] opacity-75">
                  {favorites.length}
                </span>
              </button>

              <div className="my-2 border-t border-zinc-800/70" />

              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    selectCategory(cat.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                    selectedCategoryId === cat.id
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200"
                  }`}
                >
                  <span className="truncate">{cat.name}</span>
                </button>
              ))}
            </div>
          </aside>

          {/* Channel List Column */}
          <section className="order-2 flex min-h-0 w-full flex-1 flex-col border-r border-zinc-800/80 bg-zinc-950/60 sm:order-1 sm:w-80 sm:flex-none">
            <div className="border-b border-zinc-800/70 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher une chaîne..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2 pl-9 pr-8 text-xs text-white placeholder-zinc-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                    aria-label="Effacer la recherche"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-zinc-500">
                {filteredChannels.length} chaîne
                {filteredChannels.length > 1 ? "s" : ""} affichée
                {filteredChannels.length > 1 ? "s" : ""}
              </p>
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto p-2">
              {filteredChannels.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-zinc-500">
                  <Tv className="mb-2 h-6 w-6 opacity-40" />
                  Aucune chaîne trouvée.
                </div>
              ) : (
                filteredChannels.slice(0, 300).map((channel) => {
                  const isSelected = selectedChannel?.id === channel.id;
                  const isFav = favorites.includes(channel.id);

                  return (
                    <div
                      key={channel.id}
                      onClick={() => selectChannel(channel)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectChannel(channel);
                        }
                      }}
                      className={`group flex cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 transition ${
                        isSelected
                          ? "bg-indigo-600/20 text-white ring-1 ring-indigo-500/40"
                          : "text-zinc-300 hover:bg-zinc-900"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-zinc-800">
                          <MediaPoster
                            src={channel.streamIcon}
                            alt={channel.name}
                            className="h-full w-full object-contain p-0.5"
                            fallback={<Tv className="h-4 w-4 text-zinc-600" />}
                          />
                        </div>
                        <span className="truncate text-xs font-medium">
                          {channel.name}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(channel.id);
                        }}
                        className={`shrink-0 rounded-md p-1 transition ${
                          isFav
                            ? "text-amber-400"
                            : "text-zinc-600 opacity-0 group-hover:opacity-100 hover:text-zinc-300"
                        }`}
                        aria-label={
                          isFav ? "Retirer des favoris" : "Ajouter aux favoris"
                        }
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            isFav ? "fill-amber-400" : ""
                          }`}
                        />
                      </button>
                    </div>
                  );
                })
              )}
              {filteredChannels.length > 300 && (
                <p className="py-3 text-center text-[11px] text-zinc-500">
                  Affichage limité aux 300 premières chaînes. Utilisez la
                  recherche pour affiner.
                </p>
              )}
            </div>
          </section>

          {/* Main Video Player Stage (Live TV) */}
          {!showOverlayPlayer && (
            <main
              className={`${
                selectedChannel ? "flex" : "hidden sm:flex"
              } order-1 min-w-0 shrink-0 flex-col p-3 sm:order-2 sm:flex-1 sm:p-4`}
            >
              <VideoPlayer
                channel={selectedChannel}
                isResolving={stalkerLiveUrls.resolving}
                externalError={stalkerLiveUrls.error}
                streamUrl={streamUrl}
                directUrl={directStreamUrl}
                streamMode={streamMode}
                streamFormat={streamFormat}
                isFavorite={
                  selectedChannel
                    ? favorites.includes(selectedChannel.id)
                    : false
                }
                onToggleFavorite={() => {
                  if (selectedChannel) toggleFavorite(selectedChannel.id);
                }}
                onChangeStreamMode={setStreamMode}
                onChangeStreamFormat={setStreamFormat}
              />
            </main>
          )}
        </div>
      )}

      {/* VOD / Series / Replay Overlay Player Modal */}
      {showOverlayPlayer && activePlayback && (
        <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950/95 p-4 backdrop-blur-md">
          <div className="mb-3 flex items-center justify-between">
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-white">
                {activePlayback.title}
              </h2>
              {activePlayback.subtitle && (
                <p className="truncate text-xs text-zinc-400">
                  {activePlayback.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActivePlayback(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
              Fermer
            </button>
          </div>

          <div className="min-h-0 flex-1">
            <VideoPlayer
              channel={null}
              title={activePlayback.title}
              subtitle={activePlayback.subtitle}
              isLive={false}
              isNativeVideo={overlayPlaybackUrls.isNativeVideo}
              isResolving={stalkerOverlayUrls.resolving}
              externalError={stalkerOverlayUrls.error}
              streamUrl={overlayPlaybackUrls.url}
              directUrl={overlayPlaybackUrls.directUrl}
              streamMode={streamMode}
              streamFormat={streamFormat}
              isFavorite={false}
              onToggleFavorite={() => {}}
              onChangeStreamMode={setStreamMode}
              onChangeStreamFormat={setStreamFormat}
            />
          </div>
        </div>
      )}
    </div>
  );
}
