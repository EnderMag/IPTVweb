import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface XtreamProxyPayload {
  serverUrl?: string;
  username?: string;
  password?: string;
  action?: string;
  params?: Record<string, string>;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as XtreamProxyPayload;
    const { serverUrl, username, password, action, params } = body;

    if (!serverUrl || !username || !password) {
      return NextResponse.json(
        { error: "Paramètres manquants (serverUrl, username, password)." },
        { status: 400 }
      );
    }

    let parsedUrl: URL;
    try {
      const normalized = /^https?:\/\//i.test(serverUrl.trim())
        ? serverUrl.trim().replace(/\/+$/, "")
        : `http://${serverUrl.trim().replace(/\/+$/, "")}`;
      parsedUrl = new URL(`${normalized}/player_api.php`);
    } catch {
      return NextResponse.json(
        { error: "URL du serveur IPTV invalide." },
        { status: 400 }
      );
    }

    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      return NextResponse.json(
        { error: "Seuls les protocoles HTTP et HTTPS sont supportés." },
        { status: 400 }
      );
    }

    parsedUrl.searchParams.set("username", username);
    parsedUrl.searchParams.set("password", password);
    if (action) {
      parsedUrl.searchParams.set("action", action);
    }
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") {
          parsedUrl.searchParams.set(key, value);
        }
      }
    }

    const upstream = await fetch(parsedUrl.toString(), {
      method: "GET",
      headers: {
        "User-Agent": "IPTVWebPlayer/1.0",
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });

    if (!upstream.ok) {
      return NextResponse.json(
        {
          error: `Le serveur IPTV a répondu avec le code ${upstream.status}.`,
        },
        { status: upstream.status >= 500 ? 502 : upstream.status }
      );
    }

    const text = await upstream.text();
    try {
      const json = JSON.parse(text);
      return NextResponse.json(json, {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Réponse non-JSON reçue depuis le serveur IPTV." },
        { status: 502 }
      );
    }
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");

    return NextResponse.json(
      {
        error: isTimeout
          ? "Délai d'attente dépassé lors de la connexion au serveur IPTV."
          : err instanceof Error
          ? err.message
          : "Erreur interne du proxy Xtream.",
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
