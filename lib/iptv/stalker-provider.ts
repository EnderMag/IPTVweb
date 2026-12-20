import type {
  AccountInfo,
  Category,
  Channel,
  EpgProgram,
  IPTVProvider,
  SeriesDetails,
  SeriesEpisode,
  SeriesItem,
  StalkerCredentials,
  StreamFormat,
  StreamMode,
  VodDetails,
  VodItem,
} from "./types";

interface StalkerResponse<T = unknown> {
  js?: T;
  _portalPath?: string;
  error?: string;
}

interface StalkerGenreRaw {
  id: string | number;
  title?: string;
  alias?: string;
}

interface StalkerChannelRaw {
  id: string | number;
  number?: string | number;
  name?: string;
  logo?: string;
  cmd?: string;
  tv_genre_id?: string | number;
  enable_tv_archive?: number | string;
  tv_archive_duration?: number | string;
  xmltv_id?: string;
}

interface StalkerVodRaw {
  id: string | number;
  name?: string;
  o_name?: string;
  screenshot_uri?: string;
  rating_imdb?: string | number;
  category_id?: string | number;
  cmd?: string;
  description?: string;
  actors?: string;
  director?: string;
  genres_str?: string;
  year?: string;
  time?: string | number;
  added?: string;
}

interface StalkerOrderedList<T> {
  total_items?: number | string;
  max_page_items?: number | string;
  data?: T[];
}

interface StalkerEpgRaw {
  id?: string | number;
  name?: string;
  descr?: string;
  time?: string;
  time_to?: string;
  start_timestamp?: number | string;
  stop_timestamp?: number | string;
  mark_archive?: number | string;
}

function cleanStalkerCmd(rawCmd: string): string {
  return rawCmd.replace(/^(ffmpeg|ffrt\d*|auto)\s+/i, "").trim();
}

function parseExpirationTimestamp(raw?: string | number | null): number | null {
  if (!raw) return null;
  if (typeof raw === "number") return raw > 0 ? raw : null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.toLowerCase() === "unlimited") return null;

  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n > 0 ? n : null;
  }

  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000);
}

export class StalkerPortalProvider implements IPTVProvider {
  readonly type = "stalker" as const;
  private readonly serverUrl: string;
  private readonly macAddress: string;

  private token: string | null = null;
  private tokenFetchedAt = 0;
  private portalPath: string | undefined = undefined;

  private vodCache: VodItem[] = [];
  private seriesCache: SeriesItem[] = [];

  constructor(credentials: StalkerCredentials) {
    this.serverUrl = credentials.serverUrl.trim();
    this.macAddress = credentials.macAddress.trim().toUpperCase();
  }

  private async request<T>(
    type: string,
    action: string,
    params?: Record<string, string>,
    skipToken = false
  ): Promise<StalkerResponse<T>> {
    if (!skipToken && action !== "handshake") {
      await this.ensureToken();
    }

    const res = await fetch("/api/stalker", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        serverUrl: this.serverUrl,
        macAddress: this.macAddress,
        portalPath: this.portalPath,
        token: skipToken ? undefined : this.token || undefined,
        type,
        action,
        params,
      }),
    });

    const data = (await res.json().catch(() => null)) as StalkerResponse<T> | null;
    if (!res.ok || !data) {
      throw new Error(
        data?.error || `Erreur portail Stalker (HTTP ${res.status})`
      );
    }

    if (data._portalPath && !this.portalPath) {
      this.portalPath = data._portalPath;
    }

    return data;
  }

  private async ensureToken(forceRefresh = false): Promise<string> {
    const ageMs = Date.now() - this.tokenFetchedAt;
    if (!forceRefresh && this.token && ageMs < 50 * 60 * 1000) {
      return this.token;
    }

    const handshake = await this.request<{ token?: string }>(
      "stb",
      "handshake",
      undefined,
      true
    );

    const token = handshake?.js?.token;
    if (!token) {
      throw new Error("Handshake Stalker échoué : aucun token reçu.");
    }

    this.token = token;
    this.tokenFetchedAt = Date.now();
    return token;
  }

  private wrapModeUrl(directUrl: string, mode: StreamMode): string {
    if (mode === "direct") return directUrl;
    return `/api/stream?url=${encodeURIComponent(directUrl)}`;
  }

  async authenticate(): Promise<AccountInfo> {
    this.token = null;
    this.portalPath = undefined;
    await this.ensureToken(true);

    const profileRes = await this.request<Record<string, unknown>>(
      "stb",
      "get_profile"
    );
    if (!profileRes?.js || typeof profileRes.js !== "object") {
      throw new Error(
        "Authentification Stalker refusée par le portail (MAC invalide ou bloquée)."
      );
    }

    let expDate: number | null = null;
    try {
      const infoRes = await this.request<{
        expire_date?: string | number;
        end_date?: string | number;
        phone?: string;
      }>("account_info", "get_main_info");

      const infoJs = infoRes?.js;
      expDate =
        parseExpirationTimestamp(infoJs?.expire_date) ??
        parseExpirationTimestamp(infoJs?.end_date) ??
        parseExpirationTimestamp(infoJs?.phone);
    } catch {
      // Some portals disable account_info; profile succeeded so allow login
    }

    const profile = profileRes.js;
    const statusStr =
      profile.status === 0 || String(profile.status) === "0"
        ? "Active"
        : String(profile.status || "Active");

    return {
      username: this.macAddress,
      status: statusStr,
      expDate,
      isTrial: false,
      activeCons: 1,
      maxCons: 1,
      createdAt: null,
      allowedOutputFormats: ["m3u8", "ts"],
      serverUrl: this.serverUrl,
    };
  }

  async getLiveCategories(): Promise<Category[]> {
    const res = await this.request<StalkerGenreRaw[]>("itv", "get_genres");
    const list = Array.isArray(res.js) ? res.js : [];
    return list
      .filter((g) => String(g.id) !== "*")
      .map((g) => ({
        id: String(g.id),
        name: g.title || g.alias || "Sans catégorie",
      }));
  }

  async getLiveChannels(categoryId?: string): Promise<Channel[]> {
    // Try get_all_channels first (fast single request)
    try {
      const allRes = await this.request<StalkerOrderedList<StalkerChannelRaw>>(
        "itv",
        "get_all_channels"
      );
      const list = Array.isArray(allRes.js?.data) ? allRes.js.data : [];
      if (list.length > 0) {
        const mapped = list.map((ch) => ({
          id: String(ch.id),
          num: ch.number ? Number(ch.number) : undefined,
          name: ch.name || `Chaîne ${ch.id}`,
          streamIcon: ch.logo || undefined,
          epgChannelId: ch.xmltv_id || undefined,
          categoryId: String(ch.tv_genre_id ?? ""),
          streamType: "live",
          tvArchive: String(ch.enable_tv_archive) === "1",
          tvArchiveDuration: Number(ch.tv_archive_duration ?? 0),
          cmd: ch.cmd || String(ch.id),
        }));
        if (categoryId && categoryId !== "all") {
          return mapped.filter((c) => c.categoryId === categoryId);
        }
        return mapped;
      }
    } catch {
      // Fallback to paginated get_ordered_list
    }

    const res = await this.request<StalkerOrderedList<StalkerChannelRaw>>(
      "itv",
      "get_ordered_list",
      {
        genre: categoryId && categoryId !== "all" ? categoryId : "*",
        p: "1",
        sortby: "number",
      }
    );

    const list = Array.isArray(res.js?.data) ? res.js.data : [];
    return list.map((ch) => ({
      id: String(ch.id),
      num: ch.number ? Number(ch.number) : undefined,
      name: ch.name || `Chaîne ${ch.id}`,
      streamIcon: ch.logo || undefined,
      epgChannelId: ch.xmltv_id || undefined,
      categoryId: String(ch.tv_genre_id ?? ""),
      streamType: "live",
      tvArchive: String(ch.enable_tv_archive) === "1",
      tvArchiveDuration: Number(ch.tv_archive_duration ?? 0),
      cmd: ch.cmd || String(ch.id),
    }));
  }

  buildStreamUrl(
    streamId: string,
    _format?: StreamFormat,
    mode: StreamMode = "proxy"
  ): string {
    return this.wrapModeUrl(streamId, mode);
  }

  async resolveStreamUrl(
    kind: "live" | "vod" | "series",
    cmdOrId: string,
    mode: StreamMode = "proxy",
    extra?: { format?: StreamFormat; containerExtension?: string; seriesNum?: number }
  ): Promise<string> {
    const type = kind === "live" ? "itv" : kind;
    const params: Record<string, string> = {
      cmd: cmdOrId,
      series: extra?.seriesNum ? String(extra.seriesNum) : "",
      forced_storage: "0",
      disable_ad: "0",
      download: "0",
      force_ch_link_check: "0",
    };

    let res = await this.request<{ cmd?: string }>(type, "create_link", params);
    let rawCmd = res?.js?.cmd;

    // Retry once with fresh token if empty
    if (!rawCmd) {
      await this.ensureToken(true);
      res = await this.request<{ cmd?: string }>(type, "create_link", params);
      rawCmd = res?.js?.cmd;
    }

    const cleaned = rawCmd ? cleanStalkerCmd(rawCmd) : cleanStalkerCmd(cmdOrId);
    if (!/^https?:\/\//i.test(cleaned)) {
      throw new Error("Le portail Stalker n'a pas renvoyé d'URL de flux valide.");
    }

    return this.wrapModeUrl(cleaned, mode);
  }

  // ==================== VOD (Films) ====================

  async getVodCategories(): Promise<Category[]> {
    const res = await this.request<StalkerGenreRaw[]>("vod", "get_categories");
    const list = Array.isArray(res.js) ? res.js : [];
    return list
      .filter((g) => String(g.id) !== "*")
      .map((g) => ({
        id: String(g.id),
        name: g.title || g.alias || "Sans catégorie",
      }));
  }

  async getVodStreams(categoryId?: string): Promise<VodItem[]> {
    const items: VodItem[] = [];
    const targetCat = categoryId && categoryId !== "all" ? categoryId : "*";
    for (let page = 1; page <= 10; page++) {
      const res = await this.request<StalkerOrderedList<StalkerVodRaw>>(
        "vod",
        "get_ordered_list",
        {
          category: targetCat,
          p: String(page),
          sortby: "added",
        }
      );
      const data = Array.isArray(res.js?.data) ? res.js.data : [];
      if (data.length === 0) break;

      for (const v of data) {
        const rawCat = String(v.category_id ?? "");
        const resolvedCat =
          rawCat && rawCat !== "0"
            ? rawCat
            : targetCat !== "*"
            ? targetCat
            : "";
        items.push({
          id: String(v.id),
          name: v.name || v.o_name || `Film ${v.id}`,
          streamIcon: v.screenshot_uri || undefined,
          rating: v.rating_imdb ? String(v.rating_imdb) : undefined,
          categoryId: resolvedCat,
          containerExtension: "mp4",
          added: v.added,
          cmd: v.cmd || String(v.id),
        });
      }

      const total = Number(res.js?.total_items ?? 0);
      if (items.length >= total) break;
    }

    this.vodCache = items;
    return items;
  }

  async getVodInfo(vodId: string): Promise<VodDetails> {
    const cached = this.vodCache.find((v) => v.id === vodId);
    return {
      id: vodId,
      name: cached?.name || `Film ${vodId}`,
      rating: cached?.rating,
      cover: cached?.streamIcon,
      containerExtension: cached?.containerExtension || "mp4",
    };
  }

  buildVodUrl(
    vodId: string,
    _containerExtension = "mp4",
    mode: StreamMode = "proxy"
  ): string {
    return this.wrapModeUrl(vodId, mode);
  }

  // ==================== Séries ====================

  async getSeriesCategories(): Promise<Category[]> {
    const res = await this.request<StalkerGenreRaw[]>(
      "series",
      "get_categories"
    );
    const list = Array.isArray(res.js) ? res.js : [];
    return list
      .filter((g) => String(g.id) !== "*")
      .map((g) => ({
        id: String(g.id),
        name: g.title || g.alias || "Sans catégorie",
      }));
  }

  async getSeries(categoryId?: string): Promise<SeriesItem[]> {
    const items: SeriesItem[] = [];
    const targetCat = categoryId && categoryId !== "all" ? categoryId : "*";
    for (let page = 1; page <= 10; page++) {
      const res = await this.request<StalkerOrderedList<StalkerVodRaw>>(
        "series",
        "get_ordered_list",
        {
          category: targetCat,
          p: String(page),
          sortby: "added",
        }
      );
      const data = Array.isArray(res.js?.data) ? res.js.data : [];
      if (data.length === 0) break;

      for (const s of data) {
        const rawCat = String(s.category_id ?? "");
        const resolvedCat =
          rawCat && rawCat !== "0"
            ? rawCat
            : targetCat !== "*"
            ? targetCat
            : "";
        items.push({
          id: String(s.id),
          name: s.name || s.o_name || `Série ${s.id}`,
          cover: s.screenshot_uri || undefined,
          plot: s.description || undefined,
          cast: s.actors || undefined,
          director: s.director || undefined,
          genre: s.genres_str || undefined,
          releaseDate: s.year || undefined,
          rating: s.rating_imdb ? String(s.rating_imdb) : undefined,
          categoryId: resolvedCat,
        });
      }

      const total = Number(res.js?.total_items ?? 0);
      if (items.length >= total) break;
    }

    this.seriesCache = items;
    return items;
  }

  async getSeriesInfo(seriesId: string): Promise<SeriesDetails> {
    const cached = this.seriesCache.find((s) => s.id === seriesId);
    const seasonsRes = await this.request<
      StalkerOrderedList<{
        id: string | number;
        name?: string;
        series?: number[];
        cmd?: string;
      }>
    >("series", "get_ordered_list", {
      movie_id: seriesId,
      p: "1",
    });

    const seasonsData = Array.isArray(seasonsRes.js?.data)
      ? seasonsRes.js.data
      : [];

    const episodesBySeason: Record<number, SeriesEpisode[]> = {};
    const seasons: SeriesDetails["seasons"] = [];

    seasonsData.forEach((seasonItem, idx) => {
      const seasonNum = idx + 1;
      const epList = Array.isArray(seasonItem.series)
        ? seasonItem.series
        : [];
      episodesBySeason[seasonNum] = epList.map((epNum) => ({
        id: `${seasonItem.cmd || seasonItem.id}::ep::${epNum}`,
        episodeNum: epNum,
        seasonNum,
        title: `Épisode ${epNum}`,
        containerExtension: "mp4",
        cmd: seasonItem.cmd || String(seasonItem.id),
      }));

      seasons.push({
        seasonNumber: seasonNum,
        name: seasonItem.name || `Saison ${seasonNum}`,
        episodeCount: episodesBySeason[seasonNum].length,
      });
    });

    return {
      info: cached || {
        id: seriesId,
        name: `Série ${seriesId}`,
        categoryId: "",
      },
      seasons,
      episodesBySeason,
    };
  }

  buildSeriesEpisodeUrl(
    episodeId: string,
    _containerExtension = "mp4",
    mode: StreamMode = "proxy"
  ): string {
    return this.wrapModeUrl(episodeId, mode);
  }

  // ==================== EPG & Replay ====================

  async getChannelEpg(streamId: string): Promise<EpgProgram[]> {
    const res = await this.request<StalkerEpgRaw[]>("itv", "get_short_epg", {
      ch_id: streamId,
      size: "20",
    });
    const list = Array.isArray(res.js) ? res.js : [];
    const nowSec = Math.floor(Date.now() / 1000);

    return list.map((item, idx) => {
      const startTs = Number(item.start_timestamp ?? 0);
      const stopTs = Number(item.stop_timestamp ?? 0);
      const isNow = startTs > 0 && stopTs > 0 && nowSec >= startTs && nowSec <= stopTs;
      return {
        id: String(item.id ?? `${streamId}-${idx}`),
        title: item.name || "Programme sans titre",
        description: item.descr || undefined,
        startTimestamp: startTs,
        stopTimestamp: stopTs,
        startFormatted: item.time || "",
        stopFormatted: item.time_to || "",
        nowPlaying: isNow,
        hasArchive: String(item.mark_archive) === "1",
      };
    });
  }

  buildCatchupUrl(
    streamId: string,
    _startTimestamp: number,
    _durationMinutes: number,
    _format?: StreamFormat,
    mode: StreamMode = "proxy"
  ): string {
    return this.wrapModeUrl(streamId, mode);
  }
}
