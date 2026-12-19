import { NextRequest, NextResponse } from "next/server";
import { spawn, spawnSync } from "node:child_process";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function hasLocalFfmpeg(): boolean {
  try {
    const res = spawnSync("ffmpeg", ["-version"], {
      stdio: "ignore",
      timeout: 2000,
    });
    return res.status === 0;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const statusCheck = request.nextUrl.searchParams.get("status");
  const customWorker = request.nextUrl.searchParams.get("worker")?.trim();
  const envWorker = process.env.FFMPEG_WORKER_URL?.trim();
  const workerBase = (customWorker || envWorker || "").replace(/\/+$/, "");

  if (statusCheck === "1") {
    if (workerBase) {
      return NextResponse.json({ available: true, mode: "worker" });
    }
    const local = hasLocalFfmpeg();
    return NextResponse.json({
      available: local,
      mode: local ? "local" : "none",
    });
  }

  const targetUrl = request.nextUrl.searchParams.get("url");
  if (!targetUrl) {
    return NextResponse.json(
      { error: "Paramètre 'url' manquant." },
      { status: 400 }
    );
  }

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(targetUrl);
  } catch {
    return NextResponse.json({ error: "URL cible invalide." }, { status: 400 });
  }

  if (parsedTarget.protocol !== "http:" && parsedTarget.protocol !== "https:") {
    return NextResponse.json(
      { error: "Protocole non supporté." },
      { status: 400 }
    );
  }

  // 1. If an external FFmpeg Worker URL is configured, relay to it
  if (workerBase) {
    try {
      const workerUrl = new URL(`${workerBase}/transcode`);
      workerUrl.searchParams.set("url", parsedTarget.toString());

      const headers: Record<string, string> = {};
      if (process.env.FFMPEG_WORKER_SECRET) {
        headers["X-Transcode-Secret"] = process.env.FFMPEG_WORKER_SECRET;
      }

      const upstream = await fetch(workerUrl.toString(), {
        method: "GET",
        headers,
        signal: request.signal,
        cache: "no-store",
      });

      if (!upstream.ok || !upstream.body) {
        return NextResponse.json(
          { error: `Le worker FFmpeg a répondu avec HTTP ${upstream.status}.` },
          { status: upstream.status || 502 }
        );
      }

      return new NextResponse(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": upstream.headers.get("content-type") || "video/mp4",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
          "X-Accel-Buffering": "no",
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Impossible de joindre le worker FFmpeg distant." },
        { status: 502 }
      );
    }
  }

  // 2. Fallback: local FFmpeg binary (dev / VPS / Docker)
  if (!hasLocalFfmpeg()) {
    return NextResponse.json(
      {
        error:
          "FFmpeg non disponible sur cet hébergement Serverless. Déployez le dossier ffmpeg-worker/ sur un VPS/Docker et configurez FFMPEG_WORKER_URL.",
      },
      { status: 501 }
    );
  }

  const ffmpegArgs = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-user_agent",
    "VLC/3.0.20 LibVLC/3.0.20",
    "-reconnect",
    "1",
    "-reconnect_streamed",
    "1",
    "-reconnect_delay_max",
    "3",
    "-i",
    parsedTarget.toString(),
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ac",
    "2",
    "-ar",
    "48000",
    "-movflags",
    "frag_keyframe+empty_moov+default_base_moof",
    "-f",
    "mp4",
    "pipe:1",
  ];

  const ffmpeg = spawn("ffmpeg", ffmpegArgs, {
    stdio: ["ignore", "pipe", "pipe"],
  });

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      ffmpeg.stdout.on("data", (chunk: Buffer) => {
        if (!closed) {
          controller.enqueue(new Uint8Array(chunk));
        }
      });

      ffmpeg.stdout.on("end", () => {
        if (!closed) {
          closed = true;
          controller.close();
        }
      });

      ffmpeg.on("error", (err) => {
        if (!closed) {
          closed = true;
          controller.error(err);
        }
      });

      request.signal.addEventListener("abort", () => {
        if (!ffmpeg.killed) {
          ffmpeg.kill("SIGKILL");
        }
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Ignore
          }
        }
      });
    },
    cancel() {
      if (!ffmpeg.killed) {
        ffmpeg.kill("SIGKILL");
      }
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "video/mp4",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "X-Accel-Buffering": "no",
    },
  });
}
