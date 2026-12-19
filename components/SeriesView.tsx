"use client";

import { useMemo, useState } from "react";
import {
  Clapperboard,
  Search,
  Star,
  Play,
  X,
  Loader2,
  Layers,
  ArrowLeft,
  Download,
} from "lucide-react";
import { useIPTVStore } from "@/store/use-iptv-store";
import { createIPTVProvider } from "@/lib/iptv/provider-factory";
import { downloadVodMedia } from "@/lib/iptv/download";
import type { SeriesDetails, SeriesEpisode, SeriesItem } from "@/lib/iptv/types";
import { MediaPoster } from "./MediaPoster";

export function SeriesView() {
  const {
    credentials,
    seriesCategories,
    seriesItems,
    selectedSeriesCategoryId,
    isLoadingSeries,
    searchQuery,
    selectSeriesCategory,
    setSearchQuery,
    setActivePlayback,
  } = useIPTVStore();

  const [selectedSeries, setSelectedSeries] = useState<SeriesItem | null>(null);
  const [seriesDetails, setSeriesDetails] = useState<SeriesDetails | null>(
    null
  );
  const [activeSeason, setActiveSeason] = useState<number>(1);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingSeason, setDownloadingSeason] = useState(false);

  const handleDownloadEpisode = async (ep: SeriesEpisode) => {
    if (!credentials || !selectedSeries) return;
    setDownloadingId(ep.id);
    try {
      await downloadVodMedia(credentials, {
        kind: "series",
        id: ep.id,
        title: `${selectedSeries.name} S${String(ep.seasonNum).padStart(
          2,
          "0"
        )}E${String(ep.episodeNum).padStart(2, "0")}`,
        containerExtension: ep.containerExtension || "mp4",
        cmd: ep.cmd,
        seriesNum: ep.episodeNum,
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadSeason = async (episodes: SeriesEpisode[]) => {
    if (!credentials || !selectedSeries || downloadingSeason) return;
    setDownloadingSeason(true);
    try {
      for (const ep of episodes) {
        await handleDownloadEpisode(ep);
        await new Promise((r) => setTimeout(r, 800));
      }
    } finally {
      setDownloadingSeason(false);
    }
  };

  const filteredSeries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seriesItems.filter((item) => {
      if (
        selectedSeriesCategoryId !== "all" &&
        item.categoryId !== selectedSeriesCategoryId
      ) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [seriesItems, selectedSeriesCategoryId, searchQuery]);

  const handleOpenSeries = async (item: SeriesItem) => {
    setSelectedSeries(item);
    setSeriesDetails(null);
    if (!credentials) return;

    setLoadingDetails(true);
    try {
      const provider = createIPTVProvider(credentials);
      const details = await provider.getSeriesInfo(item.id);
      setSeriesDetails(details);
      if (details.seasons.length > 0) {
        setActiveSeason(details.seasons[0].seasonNumber);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingDetails(false);
    }
  };

  const handlePlayEpisode = (ep: SeriesEpisode) => {
    if (!selectedSeries) return;
    setActivePlayback({
      kind: "series",
      id: ep.id,
      title: `${selectedSeries.name} — S${String(ep.seasonNum).padStart(
        2,
        "0"
      )}E${String(ep.episodeNum).padStart(2, "0")}`,
      subtitle: ep.title,
      isLive: false,
      containerExtension: ep.containerExtension || "mp4",
      cmd: ep.cmd,
      seriesNum: ep.episodeNum,
    });
  };

  if (isLoadingSeries) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
        <p className="text-sm">Chargement du catalogue Séries...</p>
      </div>
    );
  }

  // Series Detail & Episodes View
  if (selectedSeries) {
    const episodes =
      seriesDetails?.episodesBySeason[activeSeason] ?? [];

    return (
      <div className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-6">
        <button
          type="button"
          onClick={() => setSelectedSeries(null)}
          className="mb-4 inline-flex w-fit items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Retour aux séries
        </button>

        <div className="flex flex-col gap-6 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-5 sm:flex-row">
          <div className="h-56 w-40 shrink-0 overflow-hidden rounded-xl bg-zinc-950">
            <MediaPoster
              src={seriesDetails?.info.cover || selectedSeries.cover}
              alt={selectedSeries.name}
              className="h-full w-full object-cover"
              fallback={
                <div className="flex h-full w-full items-center justify-center text-zinc-700">
                  <Clapperboard className="h-10 w-10" />
                </div>
              }
            />
          </div>

          <div className="flex-1">
            <h2 className="text-2xl font-bold text-white">
              {seriesDetails?.info.name || selectedSeries.name}
            </h2>
            {(seriesDetails?.info.genre || selectedSeries.genre) && (
              <p className="mt-1 text-xs text-indigo-300">
                {seriesDetails?.info.genre || selectedSeries.genre}
              </p>
            )}
            {(seriesDetails?.info.plot || selectedSeries.plot) && (
              <p className="mt-3 max-w-3xl text-xs leading-relaxed text-zinc-400">
                {seriesDetails?.info.plot || selectedSeries.plot}
              </p>
            )}
          </div>
        </div>

        {loadingDetails ? (
          <div className="flex items-center justify-center py-12 text-sm text-zinc-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
            Chargement des saisons et épisodes...
          </div>
        ) : (
          <div className="mt-6">
            {/* Season Tabs & Batch Download */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {seriesDetails?.seasons.map((season) => (
                  <button
                    key={season.seasonNumber}
                    type="button"
                    onClick={() => setActiveSeason(season.seasonNumber)}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                      activeSeason === season.seasonNumber
                        ? "bg-indigo-600 text-white"
                        : "border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {season.name} ({season.episodeCount})
                  </button>
                ))}
              </div>

              {episodes.length > 0 && (
                <button
                  type="button"
                  disabled={downloadingSeason}
                  onClick={() => handleDownloadSeason(episodes)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-60"
                >
                  {downloadingSeason ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Télécharger la saison ({episodes.length})
                </button>
              )}
            </div>

            {/* Episodes List */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {episodes.map((ep) => (
                <div
                  key={ep.id}
                  onClick={() => handlePlayEpisode(ep)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handlePlayEpisode(ep);
                    }
                  }}
                  className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3 text-left transition hover:border-indigo-500/50 hover:bg-zinc-900"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-indigo-400">
                      Épisode {ep.episodeNum}
                    </span>
                    <p className="truncate text-xs font-medium text-zinc-200 group-hover:text-white">
                      {ep.title}
                    </p>
                    {ep.duration && (
                      <span className="text-[10px] text-zinc-500">
                        {ep.duration}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadEpisode(ep);
                      }}
                      title="Télécharger cet épisode"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800/80 text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
                    >
                      {downloadingId === ep.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400 transition group-hover:bg-indigo-600 group-hover:text-white">
                      <Play className="h-3.5 w-3.5 translate-x-0.5" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      {/* Categories Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-900/40 md:flex">
        <div className="border-b border-zinc-800/70 px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Catégories Séries
          </h2>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          <button
            type="button"
            onClick={() => selectSeriesCategory("all")}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
              selectedSeriesCategoryId === "all"
                ? "bg-indigo-600 text-white"
                : "text-zinc-300 hover:bg-zinc-800/70"
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Layers className="h-3.5 w-3.5 shrink-0" />
              Toutes les séries
            </span>
            <span className="text-[11px] opacity-75">{seriesItems.length}</span>
          </button>

          <div className="my-2 border-t border-zinc-800/70" />

          {seriesCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => selectSeriesCategory(cat.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                selectedSeriesCategoryId === cat.id
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200"
              }`}
            >
              <span className="truncate">{cat.name}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Series Grid */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/70 px-4 py-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher une série..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2 pl-9 pr-8 text-xs text-white placeholder-zinc-500 outline-none transition focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <span className="text-xs text-zinc-500">
            {filteredSeries.length} série
            {filteredSeries.length > 1 ? "s" : ""}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {filteredSeries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-sm text-zinc-500">
              <Clapperboard className="mb-2 h-8 w-8 opacity-40" />
              Aucune série trouvée.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filteredSeries.slice(0, 120).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenSeries(item)}
                  className="group flex flex-col overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/60 text-left transition hover:border-indigo-500/50 hover:bg-zinc-900"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-950">
                    <MediaPoster
                      src={item.cover}
                      alt={item.name}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      fallback={
                        <div className="flex h-full w-full items-center justify-center text-zinc-700">
                          <Clapperboard className="h-8 w-8" />
                        </div>
                      }
                    />
                    {item.rating && item.rating !== "0" && (
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400 backdrop-blur">
                        <Star className="h-2.5 w-2.5 fill-amber-400" />
                        {item.rating}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-2 text-xs font-medium text-zinc-200 group-hover:text-white">
                      {item.name}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
