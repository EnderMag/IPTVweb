export type ProviderType = "xtream" | "m3u" | "stalker";

export type StreamMode = "direct" | "proxy";
export type StreamFormat = "m3u8" | "ts";
export type AppTab = "live" | "vod" | "series" | "epg" | "replay";

export interface XtreamCredentials {
  provider: "xtream";
  serverUrl: string;
  username: string;
  password: string;
}

export interface StalkerCredentials {
  provider: "stalker";
  serverUrl: string;
  macAddress: string;
}

export type ProviderCredentials = XtreamCredentials | StalkerCredentials;

export interface AccountInfo {
  username: string;
  status: string;
  expDate: number | null;
  isTrial: boolean;
  activeCons: number;
  maxCons: number;
  createdAt: number | null;
  allowedOutputFormats: string[];
  serverUrl: string;
  timezone?: string;
}

export interface Category {
  id: string;
  name: string;
  parentId?: number;
}

export interface Channel {
  id: string;
  num?: number;
  name: string;
  streamIcon?: string;
  epgChannelId?: string;
  categoryId: string;
  streamType: string;
  tvArchive?: boolean;
  tvArchiveDuration?: number;
  cmd?: string;
}

export interface VodItem {
  id: string;
  name: string;
  streamIcon?: string;
  rating?: string;
  categoryId: string;
  containerExtension: string;
  added?: string;
  cmd?: string;
}

export interface VodDetails {
  id: string;
  name: string;
  plot?: string;
  cast?: string;
  director?: string;
  genre?: string;
  releaseDate?: string;
  duration?: string;
  rating?: string;
  backdrop?: string;
  cover?: string;
  containerExtension: string;
  cmd?: string;
}

export interface SeriesItem {
  id: string;
  name: string;
  cover?: string;
  plot?: string;
  cast?: string;
  director?: string;
  genre?: string;
  releaseDate?: string;
  rating?: string;
  categoryId: string;
}

export interface SeriesEpisode {
  id: string;
  episodeNum: number;
  seasonNum: number;
  title: string;
  containerExtension: string;
  duration?: string;
  plot?: string;
  cover?: string;
  cmd?: string;
}

export interface SeriesDetails {
  info: SeriesItem;
  seasons: { seasonNumber: number; name: string; episodeCount: number }[];
  episodesBySeason: Record<number, SeriesEpisode[]>;
}

export interface EpgProgram {
  id: string;
  title: string;
  description?: string;
  startTimestamp: number;
  stopTimestamp: number;
  startFormatted: string;
  stopFormatted: string;
  nowPlaying: boolean;
  hasArchive: boolean;
}

/**
 * Adapter interface for IPTV providers.
 * Implement this interface to add new protocols (M3U, Stalker Portal, etc.)
 * without modifying the frontend components.
 */
export interface IPTVProvider {
  readonly type: ProviderType;
  authenticate(): Promise<AccountInfo>;
  getLiveCategories(): Promise<Category[]>;
  getLiveChannels(categoryId?: string): Promise<Channel[]>;
  buildStreamUrl(
    streamId: string,
    format?: StreamFormat,
    mode?: StreamMode
  ): string;
  resolveStreamUrl?(
    kind: "live" | "vod" | "series",
    cmdOrId: string,
    mode?: StreamMode,
    extra?: { format?: StreamFormat; containerExtension?: string; seriesNum?: number }
  ): Promise<string>;

  // VOD (Films)
  getVodCategories(): Promise<Category[]>;
  getVodStreams(categoryId?: string): Promise<VodItem[]>;
  getVodInfo(vodId: string): Promise<VodDetails>;
  buildVodUrl(
    vodId: string,
    containerExtension?: string,
    mode?: StreamMode
  ): string;

  // Series
  getSeriesCategories(): Promise<Category[]>;
  getSeries(categoryId?: string): Promise<SeriesItem[]>;
  getSeriesInfo(seriesId: string): Promise<SeriesDetails>;
  buildSeriesEpisodeUrl(
    episodeId: string,
    containerExtension?: string,
    mode?: StreamMode
  ): string;

  // EPG & Replay (Catchup)
  getChannelEpg(streamId: string): Promise<EpgProgram[]>;
  buildCatchupUrl(
    streamId: string,
    startTimestamp: number,
    durationMinutes: number,
    format?: StreamFormat,
    mode?: StreamMode
  ): string;
}
