import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function resolveAndProxyUrl(target: string, baseUrl: string): string {
  try {
    const resolved = new URL(target, baseUrl).toString();
    return `/api/stream?url=${encodeURIComponent(resolved)}`;
  } catch {
    return target;
  }
}

function rewriteM3u8Playlist(content: string, baseUrl: string): string {
  const lines = content.split(/\r?\n/);

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MEDIA, #EXT-X-MAP, etc.
      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/g, (_, uri: string) => {
          return `URI="${resolveAndProxyUrl(uri, baseUrl)}"`;
        });
      }

      // Rewrite media segment or variant playlist URL
      return resolveAndProxyUrl(trimmed, baseUrl);
    })
    .join("\n");
}

export async function GET(request: NextRequest) {
  const targetUrl = request.nextUrl.searchParams.get("url");

  if (!targetUrl) {
    return NextResponse.json(
      { error: "Paramètre 'url' manquant." },
      { status: 400 }
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return NextResponse.json({ error: "URL invalide." }, { status: 400 });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json(
      { error: "Protocole non supporté." },
      { status: 400 }
    );
  }

  const connectController = new AbortController();
  const connectTimeout = setTimeout(() => connectController.abort(), 20000);
  const onClientAbort = () => connectController.abort();
  request.signal.addEventListener("abort", onClientAbort, { once: true });

  try {
    const headers: Record<string, string> = {
      "User-Agent": "VLC/3.0.20 LibVLC/3.0.20",
      Accept: "*/*",
    };

    const rangeHeader = request.headers.get("range");
    if (rangeHeader) {
      headers["Range"] = rangeHeader;
    }

    const upstream = await fetch(parsed.toString(), {
      method: "GET",
      headers,
      redirect: "follow",
      signal: connectController.signal,
      cache: "no-store",
    });
    clearTimeout(connectTimeout);

    if (upstream.status === 204) {
      return new NextResponse(null, {
        status: 204,
        headers: {
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    if (!upstream.ok && upstream.status !== 206) {
      try {
        return NextResponse.json(
          {
            error: `Flux inaccessible (HTTP ${upstream.status}).`,
            httpCode: upstream.status,
          },
          { status: upstream.status }
        );
      } catch {
        return NextResponse.json(
          {
            error: `Flux inaccessible (HTTP ${upstream.status}).`,
            httpCode: upstream.status,
          },
          {
            status: 502,
            headers: { "X-Upstream-Status": String(upstream.status) },
          }
        );
      }
    }

    const contentType = upstream.headers.get("content-type") || "";
    const finalUrl = upstream.url || parsed.toString();
    const isPlaylist =
      contentType.toLowerCase().includes("mpegurl") ||
      finalUrl.toLowerCase().includes(".m3u8");

    if (isPlaylist) {
      const playlistText = await upstream.text();
      const rewritten = rewriteM3u8Playlist(playlistText, finalUrl);

      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    const responseHeaders = new Headers();
    responseHeaders.set(
      "Content-Type",
      contentType || "application/octet-stream"
    );
    responseHeaders.set("Cache-Control", "no-store");
    responseHeaders.set("Access-Control-Allow-Origin", "*");
    responseHeaders.set("X-Accel-Buffering", "no");

    const downloadName = request.nextUrl.searchParams.get("download")?.trim();
    if (downloadName) {
      const safeName = downloadName.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");
      responseHeaders.set(
        "Content-Disposition",
        `attachment; filename="${safeName}"`
      );
    }

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      responseHeaders.set("Content-Length", contentLength);
    }
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) {
      responseHeaders.set("Content-Range", contentRange);
    }
    const acceptRanges = upstream.headers.get("accept-ranges");
    if (acceptRanges) {
      responseHeaders.set("Accept-Ranges", acceptRanges);
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    clearTimeout(connectTimeout);
    request.signal.removeEventListener("abort", onClientAbort);
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");

    return NextResponse.json(
      {
        error: isTimeout
          ? "Délai d'attente dépassé lors de la récupération du flux."
          : "Impossible de joindre le serveur de streaming.",
      },
      { status: isTimeout ? 504 : 502 }
    );
  }
}
