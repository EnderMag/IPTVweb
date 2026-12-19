import http from "node:http";
import { spawn } from "node:child_process";

const PORT = Number(process.env.PORT || 8080);
const SHARED_SECRET = process.env.TRANSCODE_SECRET || "";

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Range, X-Transcode-Secret");
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (reqUrl.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "streampulse-ffmpeg-worker" }));
    return;
  }

  if (reqUrl.pathname !== "/transcode") {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  if (SHARED_SECRET) {
    const token = reqUrl.searchParams.get("secret") || req.headers["x-transcode-secret"];
    if (token !== SHARED_SECRET) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
  }

  const targetUrl = reqUrl.searchParams.get("url");
  if (!targetUrl) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Missing url query parameter" }));
    return;
  }

  let parsedTarget;
  try {
    parsedTarget = new URL(targetUrl);
  } catch {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Invalid target url" }));
    return;
  }

  if (parsedTarget.protocol !== "http:" && parsedTarget.protocol !== "https:") {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Unsupported protocol" }));
    return;
  }

  // Video passthrough (-c:v copy) + Audio E-AC-3/AC-3/DTS -> AAC Stereo 192k (-ac 2)
  // Output fragmented MP4 stream compatible with HTML5 <video>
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

  let headersSent = false;
  let stderrBuffer = "";

  ffmpeg.stderr.on("data", (chunk) => {
    stderrBuffer += chunk.toString();
    if (stderrBuffer.length > 2000) {
      stderrBuffer = stderrBuffer.slice(-2000);
    }
  });

  ffmpeg.stdout.once("data", (firstChunk) => {
    headersSent = true;
    res.writeHead(200, {
      "Content-Type": "video/mp4",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    res.write(firstChunk);
    ffmpeg.stdout.pipe(res);
  });

  ffmpeg.on("error", (err) => {
    if (!headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `FFmpeg launch failed: ${err.message}` }));
    }
  });

  ffmpeg.on("close", (code) => {
    if (!headersSent && !res.writableEnded) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: `FFmpeg exited with code ${code}`,
          detail: stderrBuffer.trim(),
        })
      );
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  req.on("close", () => {
    if (!ffmpeg.killed) {
      ffmpeg.kill("SIGKILL");
    }
  });
});

server.listen(PORT, () => {
  console.log(`StreamPulse FFmpeg Worker listening on port ${PORT}`);
});
