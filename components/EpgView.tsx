"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  Search,
  Tv,
  Play,
  History,
  Loader2,
  X,
  Radio,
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
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

export function EpgView() {
  const {
    credentials,
    channels,
    searchQuery,
    setSearchQuery,
    selectChannel,
    setActiveTab,
    setActivePlayback,
  } = useIPTVStore();

  const [selectedEpgChannel, setSelectedEpgChannel] = useState<Channel | null>(
    null
  );
  const [programs, setPrograms] = useState<EpgProgram[]>([]);
  const [loadingEpg, setLoadingEpg] = useState(false);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((ch) => ch.name.toLowerCase().includes(q));
  }, [channels, searchQuery]);

  const handleSelectChannel = async (ch: Channel) => {
    setSelectedEpgChannel(ch);
    setPrograms([]);
    if (!credentials) return;

    setLoadingEpg(true);
    try {
      const provider = createIPTVProvider(credentials);
      const list = await provider.getChannelEpg(ch.id);
      setPrograms(list);
    } catch {
      setPrograms([]);
    } finally {
      setLoadingEpg(false);
    }
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const visiblePrograms = programs.filter(
    (p) => p.nowPlaying || p.stopTimestamp >= nowSec || p.stopTimestamp === 0
  );

  return (
    <div className="flex min-h-0 flex-1">
      {/* Channels List */}
      <aside className="flex w-full shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/60 sm:w-80">
        <div className="border-b border-zinc-800/70 p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Chaîne pour voir l'EPG..."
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
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {filteredChannels.slice(0, 250).map((ch) => {
            const isSelected = selectedEpgChannel?.id === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => handleSelectChannel(ch)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                  isSelected
                    ? "bg-indigo-600/20 text-white ring-1 ring-indigo-500/40"
                    : "text-zinc-300 hover:bg-zinc-900"
                }`}
              >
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
                <span className="truncate text-xs font-medium">{ch.name}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* EPG Programs Panel */}
      <main className="hidden min-w-0 flex-1 flex-col overflow-y-auto p-6 sm:flex">
        {!selectedEpgChannel ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center text-zinc-500">
            <CalendarClock className="mb-3 h-10 w-10 opacity-40" />
            <p className="text-sm font-medium text-zinc-300">
              Guide des programmes (EPG)
            </p>
            <p className="mt-1 max-w-sm text-xs">
              Sélectionnez une chaîne à gauche pour afficher sa grille TV en
              cours et à venir.
            </p>
          </div>
        ) : (
          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white">
                  {selectedEpgChannel.name}
                </h2>
                <p className="text-xs text-zinc-400">
                  Programmes en cours et à venir
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  selectChannel(selectedEpgChannel);
                  setActiveTab("live");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                <Play className="h-3.5 w-3.5 fill-white" />
                Regarder en direct
              </button>
            </div>

            {loadingEpg ? (
              <div className="flex items-center gap-2 py-12 text-sm text-zinc-400">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
                Chargement de l&apos;EPG...
              </div>
            ) : visiblePrograms.length === 0 ? (
              <p className="py-12 text-sm text-zinc-500">
                Aucune donnée EPG disponible pour cette chaîne.
              </p>
            ) : (
              <div className="space-y-3">
                {visiblePrograms.map((prog) => {
                  const progress =
                    prog.nowPlaying &&
                    prog.stopTimestamp > prog.startTimestamp
                      ? Math.min(
                          100,
                          Math.max(
                            0,
                            ((nowSec - prog.startTimestamp) /
                              (prog.stopTimestamp - prog.startTimestamp)) *
                              100
                          )
                        )
                      : 0;

                  return (
                    <div
                      key={prog.id}
                      className={`rounded-xl border p-4 transition ${
                        prog.nowPlaying
                          ? "border-indigo-500/50 bg-indigo-950/25"
                          : "border-zinc-800/80 bg-zinc-900/50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="rounded-lg bg-zinc-800 px-2.5 py-1 font-mono text-xs font-semibold text-zinc-200">
                            {formatTime(
                              prog.startTimestamp,
                              prog.startFormatted
                            )}{" "}
                            –{" "}
                            {formatTime(prog.stopTimestamp, prog.stopFormatted)}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {formatDay(prog.startTimestamp)}
                          </span>
                          {prog.nowPlaying && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-600/90 px-2 py-0.5 text-[10px] font-semibold uppercase text-white">
                              <Radio className="h-2.5 w-2.5 animate-pulse" />
                              En cours
                            </span>
                          )}
                        </div>

                        {prog.hasArchive &&
                          !prog.nowPlaying &&
                          prog.stopTimestamp < nowSec && (
                            <button
                              type="button"
                              onClick={() => {
                                const durMin = Math.max(
                                  1,
                                  Math.round(
                                    (prog.stopTimestamp - prog.startTimestamp) /
                                      60
                                  )
                                );
                                setActivePlayback({
                                  kind: "replay",
                                  id: `${selectedEpgChannel.id}-${prog.id}`,
                                  title: prog.title,
                                  subtitle: `Replay • ${selectedEpgChannel.name}`,
                                  isLive: false,
                                  replayMeta: {
                                    streamId: selectedEpgChannel.id,
                                    startTimestamp: prog.startTimestamp,
                                    durationMinutes: durMin,
                                  },
                                });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-600/30"
                            >
                              <History className="h-3 w-3" />
                              Replay
                            </button>
                          )}
                      </div>

                      <h3 className="mt-2 text-sm font-semibold text-white">
                        {prog.title}
                      </h3>
                      {prog.description && (
                        <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                          {prog.description}
                        </p>
                      )}

                      {prog.nowPlaying && (
                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full bg-indigo-500 transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      )}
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
