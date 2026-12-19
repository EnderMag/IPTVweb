"use client";

import { useMemo, useState } from "react";
import {
  History,
  Search,
  Tv,
  Play,
  Loader2,
  X,
  Clock,
} from "lucide-react";
import { useIPTVStore } from "@/store/use-iptv-store";
import { createIPTVProvider } from "@/lib/iptv/provider-factory";
import type { Channel, EpgProgram } from "@/lib/iptv/types";

function formatTime(ts: number, fallback: string): string {
  if (!ts) return fallback;
  return new Date(ts * 1000).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDay(ts: number): string {
  if (!ts) return "";
  return new Date(ts * 1000).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "2-digit",
    month: "short",
  });
}

export function ReplayView() {
  const {
    credentials,
    channels,
    searchQuery,
    setSearchQuery,
    setActivePlayback,
  } = useIPTVStore();

  const [selectedReplayChannel, setSelectedReplayChannel] =
    useState<Channel | null>(null);
  const [programs, setPrograms] = useState<EpgProgram[]>([]);
  const [loading, setLoading] = useState(false);

  const replayChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      if (!ch.tvArchive) return false;
      if (q && !ch.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [channels, searchQuery]);

  const handleSelectChannel = async (ch: Channel) => {
    setSelectedReplayChannel(ch);
    setPrograms([]);
    if (!credentials) return;

    setLoading(true);
    try {
      const provider = createIPTVProvider(credentials);
      const list = await provider.getChannelEpg(ch.id);
      const nowSec = Math.floor(Date.now() / 1000);
      const pastArchives = list
        .filter((p) => p.hasArchive && p.stopTimestamp < nowSec)
        .sort((a, b) => b.startTimestamp - a.startTimestamp);
      setPrograms(pastArchives);
    } catch {
      setPrograms([]);
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchReplay = (prog: EpgProgram) => {
    if (!selectedReplayChannel) return;
    const durationMinutes = Math.max(
      1,
      Math.round((prog.stopTimestamp - prog.startTimestamp) / 60)
    );
    setActivePlayback({
      kind: "replay",
      id: `${selectedReplayChannel.id}-${prog.id}`,
      title: prog.title,
      subtitle: `Replay • ${selectedReplayChannel.name}`,
      isLive: false,
      replayMeta: {
        streamId: selectedReplayChannel.id,
        startTimestamp: prog.startTimestamp,
        durationMinutes,
      },
    });
  };

  return (
    <div className="flex min-h-0 flex-1">
      {/* Replay-enabled Channels */}
      <aside className="flex w-full shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/60 sm:w-80">
        <div className="border-b border-zinc-800/70 p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Chaînes avec Replay..."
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
          <p className="mt-2 text-[11px] text-zinc-500">
            {replayChannels.length} chaîne
            {replayChannels.length > 1 ? "s" : ""} avec Replay disponible
          </p>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {replayChannels.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-zinc-500">
              <History className="mb-2 h-6 w-6 opacity-40" />
              Aucune chaîne avec Replay trouvée.
            </div>
          ) : (
            replayChannels.slice(0, 250).map((ch) => {
              const isSelected = selectedReplayChannel?.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "bg-indigo-600/20 text-white ring-1 ring-indigo-500/40"
                      : "text-zinc-300 hover:bg-zinc-900"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-zinc-800">
                      {ch.streamIcon ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={ch.streamIcon}
                          alt={ch.name}
                          loading="lazy"
                          className="h-full w-full object-contain p-0.5"
                        />
                      ) : (
                        <Tv className="h-4 w-4 text-zinc-600" />
                      )}
                    </div>
                    <span className="truncate text-xs font-medium">
                      {ch.name}
                    </span>
                  </div>
                  {ch.tvArchiveDuration ? (
                    <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                      {ch.tvArchiveDuration}j
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Past Programs List */}
      <main className="hidden min-w-0 flex-1 flex-col overflow-y-auto p-6 sm:flex">
        {!selectedReplayChannel ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center text-zinc-500">
            <History className="mb-3 h-10 w-10 opacity-40" />
            <p className="text-sm font-medium text-zinc-300">
              Replay / Catch-up TV
            </p>
            <p className="mt-1 max-w-sm text-xs">
              Sélectionnez une chaîne à gauche pour parcourir ses émissions
              passées disponibles en replay.
            </p>
          </div>
        ) : (
          <div>
            <div className="mb-6 border-b border-zinc-800/80 pb-4">
              <h2 className="text-xl font-bold text-white">
                Replay — {selectedReplayChannel.name}
              </h2>
              <p className="text-xs text-zinc-400">
                Cliquez sur un programme passé pour lancer la rediffusion
              </p>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-12 text-sm text-zinc-400">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
                Chargement des replays disponibles...
              </div>
            ) : programs.length === 0 ? (
              <p className="py-12 text-sm text-zinc-500">
                Aucun programme archivé trouvé pour cette chaîne.
              </p>
            ) : (
              <div className="space-y-3">
                {programs.map((prog) => {
                  const durMin = Math.max(
                    1,
                    Math.round((prog.stopTimestamp - prog.startTimestamp) / 60)
                  );
                  return (
                    <div
                      key={prog.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 transition hover:border-indigo-500/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                          <span className="capitalize text-indigo-300">
                            {formatDay(prog.startTimestamp)}
                          </span>
                          <span>•</span>
                          <span className="font-mono text-zinc-200">
                            {formatTime(
                              prog.startTimestamp,
                              prog.startFormatted
                            )}{" "}
                            –{" "}
                            {formatTime(prog.stopTimestamp, prog.stopFormatted)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-500">
                            <Clock className="h-3 w-3" />
                            {durMin} min
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-white">
                          {prog.title}
                        </h3>
                        {prog.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                            {prog.description}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleLaunchReplay(prog)}
                        className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
                      >
                        <Play className="h-3.5 w-3.5 fill-white" />
                        Lancer le Replay
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
