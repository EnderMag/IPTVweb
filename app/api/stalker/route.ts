import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface StalkerProxyPayload {
  serverUrl?: string;
  macAddress?: string;
  portalPath?: string;
  token?: string;
  type?: string;
  action?: string;
  params?: Record<string, string>;
}

function normalizeMac(raw: string): string {
  const hex = raw.replace(/[^a-fA-F0-9]/g, "").toUpperCase();
  if (hex.length !== 12) {
    return raw.trim().toUpperCase();
  }
  return hex.match(/.{2}/g)!.join(":");
}

function calculateMagCrypto(mac: string) {
  const snHash = createHash("md5").update(mac, "utf8").digest("hex").toUpperCase();
  const snCut = snHash.slice(0, 13);
  const deviceId1 = createHash("sha256")
    .update(mac, "utf8")
    .digest("hex")
    .toUpperCase();
  const deviceId2 = createHash("sha256")
    .update(snCut, "utf8")
    .digest("hex")
    .toUpperCase();
  const signature = createHash("sha256")
    .update(`${snCut}+${mac}`, "utf8")
    .digest("hex")
    .toUpperCase();

  return { snHash, snCut, deviceId1, deviceId2, signature };
}

function parseBaseAndCandidates(rawUrl: string, explicitPath?: string): {
  baseHost: string;
  candidates: string[];
} {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;

  const parsed = new URL(withProto);
  const baseHost = `${parsed.protocol}//${parsed.host}`;
  const pathLower = parsed.pathname.toLowerCase();

  if (explicitPath) {
    return { baseHost, candidates: [explicitPath] };
  }

  // Detect priority order based on URL path
  if (pathLower.endsWith(".php")) {
    return { baseHost, candidates: [parsed.pathname] };
  }

  if (pathLower.includes("/c")) {
    return {
      baseHost,
      candidates: ["/c/portal.php", "/server/load.php", "/portal.php"],
    };
  }

  return {
    baseHost,
    candidates: ["/server/load.php", "/portal.php", "/c/portal.php"],
  };
}

async function fetchStalkerEndpoint(
  baseHost: string,
  portalPath: string,
  mac: string,
  crypto: ReturnType<typeof calculateMagCrypto>,
  type: string,
  action: string,
  token?: string,
  extraParams?: Record<string, string>
) {
  const url = new URL(`${baseHost}${portalPath}`);
  url.searchParams.set("type", type);
  url.searchParams.set("action", action);
  url.searchParams.set("JsHttpRequest", "1-xml");

  if (action === "handshake") {
    url.searchParams.set("token", token || "");
  }

  if (action === "get_profile") {
    url.searchParams.set("sn", crypto.snCut);
    url.searchParams.set("auth_second_step", "1");
  }

  if (extraParams) {
    for (const [key, val] of Object.entries(extraParams)) {
      if (val !== undefined) {
        url.searchParams.set(key, val);
      }
    }
  }

  const isHandshake = action === "handshake";
  const isProfile = action === "get_profile";

  const cookieParts = [`mac=${mac}`];
  if (!isHandshake && token) {
    cookieParts.push(`serial=${crypto.snCut}`);
  }
  cookieParts.push("stb_lang=en", "timezone=Europe/Paris");
  if (!isHandshake && token) {
    cookieParts.push(`token=${token}`);
  }

  const cookieString = isHandshake
    ? cookieParts.join("; ")
    : `${cookieParts.join("; ")};`;

  const headers: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG250 stbapp ver: 2 rev: 250 Safari/533.3",
    "X-User-Agent": "Model: MAG250; Link: WiFi",
    Referer: `${baseHost}/c/`,
    Cookie: cookieString,
  };

  if (!isHandshake && token) {
    headers["Authorization"] = `Bearer ${token}`;
    if (!isProfile) {
      headers["X-Device-Id"] = crypto.deviceId1;
    }
    headers["X-Serial-Number"] = crypto.snCut;
  }

  let currentUrl = url.toString();
  let upstream: Response | null = null;

  for (let hop = 0; hop < 3; hop++) {
    upstream = await fetch(currentUrl, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (
      upstream.status >= 300 &&
      upstream.status < 400 &&
      upstream.headers.get("location")
    ) {
      const nextLoc = upstream.headers.get("location")!;
      currentUrl = new URL(nextLoc, currentUrl).toString();
      continue;
    }
    break;
  }

  if (!upstream) {
    throw new Error("Aucune réponse du portail Stalker.");
  }

  if (!upstream.ok) {
    throw new Error(`HTTP ${upstream.status}`);
  }

  const text = await upstream.text();
  try {
    const parsed = JSON.parse(text);
    return { parsed, portalPath };
  } catch {
    throw new Error(
      `Réponse invalide (non-JSON) reçue depuis ${portalPath} (HTTP ${upstream.status}).`
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as StalkerProxyPayload;
    const {
      serverUrl,
      macAddress,
      portalPath,
      token,
      type = "stb",
      action = "handshake",
      params,
    } = body;

    if (!serverUrl || !macAddress) {
      return NextResponse.json(
        { error: "Paramètres manquants (serverUrl, macAddress)." },
        { status: 400 }
      );
    }

    const mac = normalizeMac(macAddress);
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) {
      return NextResponse.json(
        { error: "Adresse MAC invalide (format attendu : 00:1A:79:XX:XX:XX)." },
        { status: 400 }
      );
    }

    let baseHost: string;
    let candidates: string[];
    try {
      const res = parseBaseAndCandidates(serverUrl, portalPath);
      baseHost = res.baseHost;
      candidates = res.candidates;
    } catch {
      return NextResponse.json(
        { error: "URL du portail Stalker invalide." },
        { status: 400 }
      );
    }

    const crypto = calculateMagCrypto(mac);
    const hostsToTry = [baseHost];
    if (baseHost.startsWith("http://")) {
      hostsToTry.push(baseHost.replace(/^http:\/\//i, "https://"));
    }

    let lastError: string | null = null;

    for (const host of hostsToTry) {
      for (const candidatePath of candidates) {
        try {
          const result = await fetchStalkerEndpoint(
            host,
            candidatePath,
            mac,
            crypto,
            type,
            action,
            token,
            params
          );
          return NextResponse.json(
            {
              ...result.parsed,
              _portalPath: result.portalPath,
            },
            {
              status: 200,
              headers: { "Cache-Control": "no-store" },
            }
          );
        } catch (err) {
          lastError =
            err instanceof Error ? err.message : "Erreur portail Stalker";
        }
      }
    }

    const friendlyError =
      lastError === "HTTP 520"
        ? `HTTP 520 (Cloudflare / Origine) : le serveur ${baseHost} a coupé la connexion depuis Vercel. Beaucoup de portails Stalker bloquent les IP datacenter (Vercel/AWS) — testez en local (npm run dev) ou utilisez un proxy résidentiel.`
        : lastError ||
          "Impossible de joindre le portail Stalker (/server/load.php ou /portal.php).";

    return NextResponse.json({ error: friendlyError }, { status: 502 });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return NextResponse.json(
      {
        error: isTimeout
          ? "Délai d'attente dépassé lors de la connexion au portail Stalker."
          : err instanceof Error
          ? err.message
          : "Erreur interne du proxy Stalker.",
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
