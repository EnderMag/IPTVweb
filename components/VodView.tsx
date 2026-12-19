"use client";

import { useMemo, useState } from "react";
import {
  Film,
  Search,
  Star,
  Play,
  X,
  Loader2,
  Clock,
  Calendar,
  Layers,
  Download,
} from "lucide-react";
import { useIPTVStore } from "@/store/use-iptv-store";
import { createIPTVProvider } from "@/lib/iptv/provider-factory";
import { downloadVodMedia } from "@/lib/iptv/download";
import type { VodDetails, VodItem } from "@/lib/iptv/types";
import { MediaPoster } from "./MediaPoster";

export function VodView() {
  const {
    credentials,
    vodCategories,
    vodItems,
    selectedVodCategoryId,
    isLoadingVod,
    searchQuery,
    selectVodCategory,
    setSearchQuery,
    setActivePlayback,
  } = useIPTVStore();

  const [selectedVod, setSelectedVod] = useState<VodItem | null>(null);
  const [vodDetails, setVodDetails] = useState<VodDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownloadVod = async (item: VodItem, details?: VodDetails | null) => {
    if (!credentials || downloadingId) return;
    setDownloadingId(item.id);
    try {
      await downloadVodMedia(credentials, {
        kind: "vod",
        id: item.id,
        title: details?.name || item.name,
        containerExtension:
          details?.containerExtension || item.containerExtension || "mp4",
        cmd: item.cmd,
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const filteredVod = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vodItems.filter((item) => {
      if (
        selectedVodCategoryId !== "all" &&
        item.categoryId !== selectedVodCategoryId
      ) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [vodItems, selectedVodCategoryId, searchQuery]);

  const handleOpenVod = async (item: VodItem) => {
    setSelectedVod(item);
    setVodDetails(null);
    if (!credentials) return;

    setLoadingDetails(true);
    try {
      const provider = createIPTVProvider(credentials);
      const details = await provider.getVodInfo(item.id);
      setVodDetails(details);
    } catch {
      // Fallback to basic item info
    } finally {
      setLoadingDetails(false);
    }
  };

  const handlePlayVod = (item: VodItem, details?: VodDetails | null) => {
    setActivePlayback({
      kind: "vod",
      id: item.id,
      title: details?.name || item.name,
      subtitle: details?.genre || undefined,
      isLive: false,
      containerExtension:
        details?.containerExtension || item.containerExtension || "mp4",
      cmd: item.cmd,
    });
    setSelectedVod(null);
  };

  if (isLoadingVod) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
        <p className="text-sm">Chargement du catalogue Films (VOD)...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      {/* Categories Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-900/40 md:flex">
        <div className="border-b border-zinc-800/70 px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Catégories Films
          </h2>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          <button
            type="button"
            onClick={() => selectVodCategory("all")}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
              selectedVodCategoryId === "all"
                ? "bg-indigo-600 text-white"
                : "text-zinc-300 hover:bg-zinc-800/70"
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Layers className="h-3.5 w-3.5 shrink-0" />
              Tous les films
            </span>
            <span className="text-[11px] opacity-75">{vodItems.length}</span>
          </button>

          <div className="my-2 border-t border-zinc-800/70" />

          {vodCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => selectVodCategory(cat.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                selectedVodCategoryId === cat.id
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200"
              }`}
            >
              <span className="truncate">{cat.name}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Grid */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/70 px-4 py-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un film..."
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
            {filteredVod.length} film{filteredVod.length > 1 ? "s" : ""}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {filteredVod.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-sm text-zinc-500">
              <Film className="mb-2 h-8 w-8 opacity-40" />
              Aucun film trouvé.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filteredVod.slice(0, 120).map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleOpenVod(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleOpenVod(item);
                    }
                  }}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/60 text-left transition hover:border-indigo-500/50 hover:bg-zinc-900"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-950">
                    <MediaPoster
                      src={item.streamIcon}
                      alt={item.name}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      fallback={
                        <div className="flex h-full w-full items-center justify-center text-zinc-700">
                          <Film className="h-8 w-8" />
                        </div>
                      }
                    />
                    {item.rating && item.rating !== "0" && (
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400 backdrop-blur">
                        <Star className="h-2.5 w-2.5 fill-amber-400" />
                        {item.rating}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadVod(item);
                      }}
                      title="Télécharger ce film"
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-zinc-200 opacity-100 backdrop-blur transition hover:bg-indigo-600 hover:text-white sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      {downloadingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-mono uppercase text-zinc-300 backdrop-blur">
                      {item.containerExtension}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-2 text-xs font-medium text-zinc-200 group-hover:text-white">
                      {item.name}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Film Detail Modal */}
      {selectedVod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setSelectedVod(null)}
              className="absolute right-4 top-4 rounded-lg bg-zinc-800 p-2 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col gap-5 sm:flex-row">
              <div className="h-60 w-40 shrink-0 overflow-hidden rounded-xl bg-zinc-950">
                <MediaPoster
                  src={vodDetails?.cover || selectedVod.streamIcon}
                  alt={selectedVod.name}
                  className="h-full w-full object-cover"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center text-zinc-700">
                      <Film className="h-10 w-10" />
                    </div>
                  }
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col">
                <h3 className="pr-8 text-xl font-bold text-white">
                  {vodDetails?.name || selectedVod.name}
                </h3>

                {loadingDetails ? (
                  <div className="mt-4 flex items-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    Chargement des informations...
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5 text-xs text-zinc-300">
                    <div className="flex flex-wrap gap-3 text-zinc-400">
                      {vodDetails?.releaseDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {vodDetails.releaseDate}
                        </span>
                      )}
                      {vodDetails?.duration && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {vodDetails.duration}
                        </span>
                      )}
                      {(vodDetails?.rating || selectedVod.rating) && (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400" />
                          {vodDetails?.rating || selectedVod.rating}
                        </span>
                      )}
                    </div>

                    {vodDetails?.genre && (
                      <p className="text-indigo-300">{vodDetails.genre}</p>
                    )}

                    {vodDetails?.plot && (
                      <p className="leading-relaxed text-zinc-400">
                        {vodDetails.plot}
                      </p>
                    )}

                    {vodDetails?.cast && (
                      <p className="text-[11px] text-zinc-500">
                        <strong className="text-zinc-400">Casting :</strong>{" "}
                        {vodDetails.cast}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handlePlayVod(selectedVod, vodDetails)}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500"
                  >
                    <Play className="h-4 w-4 fill-white" />
                    Regarder le film
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId === selectedVod.id}
                    onClick={() => handleDownloadVod(selectedVod, vodDetails)}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-60"
                  >
                    {downloadingId === selectedVod.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Télécharger
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
