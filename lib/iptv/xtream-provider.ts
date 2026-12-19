import type {
  AccountInfo,
  Category,
  Channel,
  IPTVProvider,
  StreamFormat,
  StreamMode,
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
}

export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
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

    if (mode === "direct") {
      return directUrl;
    }

    return `/api/stream?url=${encodeURIComponent(directUrl)}`;
  }
}
