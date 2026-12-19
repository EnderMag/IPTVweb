import { createIPTVProvider } from "./provider-factory";
import type { ProviderCredentials } from "./types";

export function sanitizeFilename(name: string, ext = "mp4"): string {
  const cleanExt = ext.replace(/^\./, "").trim() || "mp4";
  const cleanBase = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  return `${cleanBase || "video"}.${cleanExt}`;
}

export function triggerDirectProxyDownload(
  directUrl: string,
  filename: string
): void {
  const proxyDownloadUrl = `/api/stream?url=${encodeURIComponent(
    directUrl
  )}&download=${encodeURIComponent(filename)}`;

  const link = document.createElement("a");
  link.href = proxyDownloadUrl;
  link.download = filename;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadVodMedia(
  credentials: ProviderCredentials,
  options: {
    kind: "vod" | "series";
    id: string;
    title: string;
    containerExtension?: string;
    cmd?: string;
    seriesNum?: number;
  }
): Promise<void> {
  const provider = createIPTVProvider(credentials);
  const ext = options.containerExtension || "mp4";
  const filename = sanitizeFilename(options.title, ext);

  let directUrl: string;
  if (provider.resolveStreamUrl) {
    directUrl = await provider.resolveStreamUrl(
      options.kind,
      options.cmd || options.id,
      "direct",
      {
        containerExtension: ext,
        seriesNum: options.seriesNum,
      }
    );
  } else if (options.kind === "vod") {
    directUrl = provider.buildVodUrl(options.id, ext, "direct");
  } else {
    directUrl = provider.buildSeriesEpisodeUrl(options.id, ext, "direct");
  }

  triggerDirectProxyDownload(directUrl, filename);
}
