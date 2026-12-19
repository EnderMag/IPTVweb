export type ProviderType = "xtream" | "m3u" | "stalker";

export type StreamMode = "direct" | "proxy";
export type StreamFormat = "m3u8" | "ts";

export interface XtreamCredentials {
  provider: "xtream";
  serverUrl: string;
  username: string;
  password: string;
}

export type ProviderCredentials = XtreamCredentials;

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
}
