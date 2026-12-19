import type {
  AccountInfo,
  Category,
  Channel,
  EpgProgram,
  IPTVProvider,
  SeriesDetails,
  SeriesEpisode,
  SeriesItem,
  StreamFormat,
  StreamMode,
  VodDetails,
  VodItem,
  XtreamCredentials,
} from "./types";

interface XtreamAuthResponse {
  user_info?: {
    username?: string;
    status?: string;
    exp_date?: string | number | null;
    is_trial?: string | number;
    active_cons?: string | number;
    max_connections?: string | number;
    created_at?: string | number | null;
    allowed_output_formats?: string[];
    auth?: number;
    message?: string;
  };
  server_info?: {
    url?: string;
    port?: string;
    https_port?: string;
    server_protocol?: string;
    timezone?: string;
  };
}

interface XtreamCategoryRaw {
  category_id: string | number;
  category_name: string;
  parent_id?: number;
}

interface XtreamStreamRaw {
  num?: number;
  name: string;
  stream_type?: string;
  stream_id: string | number;
  stream_icon?: string;
  epg_channel_id?: string;
  category_id?: string | number;
  tv_archive?: number | string;
  tv_archive_duration?: number | string;
}

interface XtreamVodRaw {
  stream_id: string | number;
  name: string;
  stream_icon?: string;
  rating?: string | number;
  category_id?: string | number;
  container_extension?: string;
  added?: string;
}

interface XtreamVodInfoRaw {
  info?: {
    name?: string;
    plot?: string;
    cast?: string;
    director?: string;
    genre?: string;
    releasedate?: string;
    duration?: string;
    rating?: string | number;
    backdrop_path?: string[];
    movie_image?: string;
  };
  movie_data?: {
    stream_id?: string | number;
    name?: string;
    container_extension?: string;
  };
}

interface XtreamSeriesRaw {
  series_id: string | number;
  name: string;
  cover?: string;
  plot?: string;
  cast?: string;
  director?: string;
  genre?: string;
  releaseDate?: string;
  rating?: string | number;
  category_id?: string | number;
}

interface XtreamEpisodeRaw {
  id: string | number;
  episode_num?: number | string;
  title?: string;
  container_extension?: string;
  info?: {
    duration?: string;
    plot?: string;
    movie_image?: string;
  };
}

interface XtreamSeriesInfoRaw {
  info?: XtreamSeriesRaw;
  seasons?: Array<{
    season_number?: number | string;
    name?: string;
    episode_count?: number | string;
  }>;
  episodes?: Record<string, XtreamEpisodeRaw[]>;
}

interface XtreamEpgRaw {
  id?: string | number;
  title?: string;
  description?: string;
  start?: string;
  end?: string;
  start_timestamp?: string | number;
  stop_timestamp?: string | number;
  now_playing?: number | string;
  has_archive?: number | string;
}

export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

function decodeXtreamBase64(input?: string): string {
  if (!input) return "";
  const trimmed = input.trim();
  if (!trimmed) return "";

  // Check if string looks like base64
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && trimmed.length % 4 === 0) {
    try {
      const binary = atob(trimmed);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      // Verify it doesn't contain control chars other than newlines/tabs
      if (!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(decoded)) {
        return decoded;
      }
    } catch {
      // Not valid UTF-8 base64, return raw
    }
  }

  return trimmed;
}

function formatCatchupDate(timestampSec: number): string {
  const d = new Date(timestampSec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate()
  )}:${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

export class XtreamCodesProvider implements IPTVProvider {
  readonly type = "xtream" as const;
  private readonly serverUrl: string;
  private readonly username: string;
  private readonly password: string;

  constructor(credentials: XtreamCredentials) {
    this.serverUrl = normalizeServerUrl(credentials.serverUrl);
    this.username = credentials.username.trim();
    this.password = credentials.password;
  }

  private async request<T>(
    action?: string,
    extraParams?: Record<string, string>
  ): Promise<T> {
    const response = await fetch("/api/xtream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        serverUrl: this.serverUrl,
        username: this.username,
        password: this.password,
        action,
        params: extraParams,
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage =
        data?.error || `Erreur serveur (${response.status})`;
      throw new Error(errorMessage);
    }

    return data as T;
  }

  private wrapModeUrl(directUrl: string, mode: StreamMode): string {
    if (mode === "direct") {
      return directUrl;
    }
    return `/api/stream?url=${encodeURIComponent(directUrl)}`;
  }

  async authenticate(): Promise<AccountInfo> {
    const data = await this.request<XtreamAuthResponse>();

    if (!data?.user_info || data.user_info.auth === 0) {
      throw new Error(
        data?.user_info?.message ||
          "Identifiants invalides ou accès refusé par le serveur."
      );
    }

    const user = data.user_info;
    const expRaw = user.exp_date ? Number(user.exp_date) : null;
    const createdRaw = user.created_at ? Number(user.created_at) : null;

    return {
      username: user.username || this.username,
      status: user.status || "Unknown",
      expDate: expRaw && !Number.isNaN(expRaw) ? expRaw : null,
      isTrial: String(user.is_trial) === "1",
      activeCons: Number(user.active_cons ?? 0),
      maxCons: Number(user.max_connections ?? 1),
      createdAt: createdRaw && !Number.isNaN(createdRaw) ? createdRaw : null,
      allowedOutputFormats: Array.isArray(user.allowed_output_formats)
        ? user.allowed_output_formats
        : ["m3u8", "ts"],
      serverUrl: this.serverUrl,
      timezone: data.server_info?.timezone,
    };
  }

  async getLiveCategories(): Promise<Category[]> {
    const raw = await this.request<XtreamCategoryRaw[]>("get_live_categories");
    if (!Array.isArray(raw)) return [];

    return raw.map((item) => ({
      id: String(item.category_id),
      name: item.category_name || "Sans catégorie",
      parentId: item.parent_id,
    }));
  }

  async getLiveChannels(categoryId?: string): Promise<Channel[]> {
    const params =
      categoryId && categoryId !== "all"
        ? { category_id: categoryId }
        : undefined;

    const raw = await this.request<XtreamStreamRaw[]>(
      "get_live_streams",
      params
    );
    if (!Array.isArray(raw)) return [];

    return raw.map((item) => ({
      id: String(item.stream_id),
      num: item.num,
      name: item.name || `Chaîne ${item.stream_id}`,
      streamIcon: item.stream_icon || undefined,
      epgChannelId: item.epg_channel_id || undefined,
      categoryId: String(item.category_id ?? ""),
      streamType: item.stream_type || "live",
      tvArchive: String(item.tv_archive) === "1",
      tvArchiveDuration: Number(item.tv_archive_duration ?? 0),
    }));
  }

  buildStreamUrl(
    streamId: string,
    format: StreamFormat = "m3u8",
    mode: StreamMode = "proxy"
  ): string {
    const directUrl = `${this.serverUrl}/live/${encodeURIComponent(
      this.username
    )}/${encodeURIComponent(this.password)}/${encodeURIComponent(
      streamId
    )}.${format}`;

    return this.wrapModeUrl(directUrl, mode);
  }

  // ==================== VOD (Films) ====================

  async getVodCategories(): Promise<Category[]> {
    const raw = await this.request<XtreamCategoryRaw[]>("get_vod_categories");
    if (!Array.isArray(raw)) return [];

    return raw.map((item) => ({
      id: String(item.category_id),
      name: item.category_name || "Sans catégorie",
      parentId: item.parent_id,
    }));
  }

  async getVodStreams(categoryId?: string): Promise<VodItem[]> {
    const params =
      categoryId && categoryId !== "all"
        ? { category_id: categoryId }
        : undefined;

    const raw = await this.request<XtreamVodRaw[]>("get_vod_streams", params);
    if (!Array.isArray(raw)) return [];

    return raw.map((item) => ({
      id: String(item.stream_id),
      name: item.name || `Film ${item.stream_id}`,
      streamIcon: item.stream_icon || undefined,
      rating: item.rating ? String(item.rating) : undefined,
      categoryId: String(item.category_id ?? ""),
      containerExtension: item.container_extension || "mp4",
      added: item.added,
    }));
  }

  async getVodInfo(vodId: string): Promise<VodDetails> {
    const raw = await this.request<XtreamVodInfoRaw>("get_vod_info", {
      vod_id: vodId,
    });
    const info = raw?.info;
    const movieData = raw?.movie_data;

    return {
      id: String(movieData?.stream_id ?? vodId),
      name: info?.name || movieData?.name || `Film ${vodId}`,
      plot: info?.plot,
      cast: info?.cast,
      director: info?.director,
      genre: info?.genre,
      releaseDate: info?.releasedate,
      duration: info?.duration,
      rating: info?.rating ? String(info.rating) : undefined,
      backdrop: Array.isArray(info?.backdrop_path)
        ? info.backdrop_path[0]
        : undefined,
      cover: info?.movie_image,
      containerExtension: movieData?.container_extension || "mp4",
    };
  }

  buildVodUrl(
    vodId: string,
    containerExtension = "mp4",
    mode: StreamMode = "proxy"
  ): string {
    const ext = containerExtension.replace(/^\./, "") || "mp4";
    const directUrl = `${this.serverUrl}/movie/${encodeURIComponent(
      this.username
    )}/${encodeURIComponent(this.password)}/${encodeURIComponent(
      vodId
    )}.${ext}`;

    return this.wrapModeUrl(directUrl, mode);
  }

  // ==================== Séries ====================

  async getSeriesCategories(): Promise<Category[]> {
    const raw = await this.request<XtreamCategoryRaw[]>(
      "get_series_categories"
    );
    if (!Array.isArray(raw)) return [];

    return raw.map((item) => ({
      id: String(item.category_id),
      name: item.category_name || "Sans catégorie",
      parentId: item.parent_id,
    }));
  }

  async getSeries(categoryId?: string): Promise<SeriesItem[]> {
    const params =
      categoryId && categoryId !== "all"
        ? { category_id: categoryId }
        : undefined;

    const raw = await this.request<XtreamSeriesRaw[]>("get_series", params);
    if (!Array.isArray(raw)) return [];

    return raw.map((item) => ({
      id: String(item.series_id),
      name: item.name || `Série ${item.series_id}`,
      cover: item.cover || undefined,
      plot: item.plot || undefined,
      cast: item.cast || undefined,
      director: item.director || undefined,
      genre: item.genre || undefined,
      releaseDate: item.releaseDate || undefined,
      rating: item.rating ? String(item.rating) : undefined,
      categoryId: String(item.category_id ?? ""),
    }));
  }

  async getSeriesInfo(seriesId: string): Promise<SeriesDetails> {
    const raw = await this.request<XtreamSeriesInfoRaw>("get_series_info", {
      series_id: seriesId,
    });

    const episodesBySeason: Record<number, SeriesEpisode[]> = {};
    const episodesRaw = raw?.episodes || {};

    for (const [seasonKey, eps] of Object.entries(episodesRaw)) {
      const seasonNum = Number(seasonKey);
      if (!Array.isArray(eps) || Number.isNaN(seasonNum)) continue;

      episodesBySeason[seasonNum] = eps.map((ep) => ({
        id: String(ep.id),
        episodeNum: Number(ep.episode_num ?? 0),
        seasonNum,
        title: ep.title || `Épisode ${ep.episode_num ?? ep.id}`,
        containerExtension: ep.container_extension || "mp4",
        duration: ep.info?.duration,
        plot: ep.info?.plot,
        cover: ep.info?.movie_image,
      }));
    }

    const seasonNumbers = Object.keys(episodesBySeason)
      .map(Number)
      .sort((a, b) => a - b);

    const seasons = seasonNumbers.map((num) => {
      const matching = raw?.seasons?.find(
        (s) => Number(s.season_number) === num
      );
      return {
        seasonNumber: num,
        name: matching?.name || `Saison ${num}`,
        episodeCount: episodesBySeason[num]?.length ?? 0,
      };
    });

    const info = raw?.info;
    return {
      info: {
        id: seriesId,
        name: info?.name || `Série ${seriesId}`,
        cover: info?.cover,
        plot: info?.plot,
        cast: info?.cast,
        director: info?.director,
        genre: info?.genre,
        releaseDate: info?.releaseDate,
        rating: info?.rating ? String(info.rating) : undefined,
        categoryId: String(info?.category_id ?? ""),
      },
      seasons,
      episodesBySeason,
    };
  }

  buildSeriesEpisodeUrl(
    episodeId: string,
    containerExtension = "mp4",
    mode: StreamMode = "proxy"
  ): string {
    const ext = containerExtension.replace(/^\./, "") || "mp4";
    const directUrl = `${this.serverUrl}/series/${encodeURIComponent(
      this.username
    )}/${encodeURIComponent(this.password)}/${encodeURIComponent(
      episodeId
    )}.${ext}`;

    return this.wrapModeUrl(directUrl, mode);
  }

  // ==================== EPG & Replay (Catchup) ====================

  async getChannelEpg(streamId: string): Promise<EpgProgram[]> {
    const raw = await this.request<{ epg_listings?: XtreamEpgRaw[] }>(
      "get_simple_data_table",
      { stream_id: streamId }
    );

    const list = raw?.epg_listings;
    if (!Array.isArray(list)) return [];

    const nowSec = Math.floor(Date.now() / 1000);

    return list.map((item, idx) => {
      const startTs = Number(item.start_timestamp ?? 0);
      const stopTs = Number(item.stop_timestamp ?? 0);
      const isNow =
        String(item.now_playing) === "1" ||
        (startTs > 0 && stopTs > 0 && nowSec >= startTs && nowSec <= stopTs);

      return {
        id: String(item.id ?? `${streamId}-${idx}`),
        title: decodeXtreamBase64(item.title) || "Programme sans titre",
        description: decodeXtreamBase64(item.description) || undefined,
        startTimestamp: startTs,
        stopTimestamp: stopTs,
        startFormatted: item.start || "",
        stopFormatted: item.end || "",
        nowPlaying: isNow,
        hasArchive: String(item.has_archive) === "1",
      };
    });
  }

  buildCatchupUrl(
    streamId: string,
    startTimestamp: number,
    durationMinutes: number,
    format: StreamFormat = "m3u8",
    mode: StreamMode = "proxy"
  ): string {
    const startFormatted = formatCatchupDate(startTimestamp);
    const dur = Math.max(1, Math.round(durationMinutes));
    const directUrl = `${this.serverUrl}/timeshift/${encodeURIComponent(
      this.username
    )}/${encodeURIComponent(this.password)}/${dur}/${startFormatted}/${encodeURIComponent(
      streamId
    )}.${format}`;

    return this.wrapModeUrl(directUrl, mode);
  }
}
