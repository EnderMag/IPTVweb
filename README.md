# StreamPulse IPTV

Lecteur IPTV web moderne construit avec **Next.js 15 (App Router)**, **React**, **TypeScript**, **Tailwind CSS** et **Zustand**, prêt à être déployé sur Vercel ou auto-hébergé.

## Fonctionnalités

- **Double support de protocoles** (architecture modulaire via l'interface `IPTVProvider`) :
  - **Xtream Codes API** (`player_api.php`)
  - **Stalker Portal / Ministra (MAG250)** (`/server/load.php`, `/portal.php`, `/c/portal.php`) avec calcul cryptographique automatique (`SnCut` MD5, `DeviceId1`/`DeviceId2`/`Signature` SHA-256), `handshake`, `get_profile`, `get_main_info` et résolution `create_link`
- **Live TV, Films (VOD), Séries, EPG & Replay (Catch-up)** :
  - Catégories, favoris persistés dans `localStorage` et recherche instantanée
  - Fiches détaillées Films & Séries (saisons / épisodes)
  - Guide des programmes EPG avec barre de progression en temps réel et lancement direct du Replay
- **Lecteur vidéo avancé (`hls.js` & `mpegts.js`)** :
  - Support HLS (`.m3u8`), MPEG-TS (`.ts`) et vidéo HTML5 native (`.mp4`, `.mkv`, etc.) avec détection automatique du format
  - HUD télémétrie en haut à droite (badge qualité `4K UHD` / `1080p FHD` / `720p HD`, résolution, FPS en direct, débit, codec)
  - Affichage détaillé des codes d'erreur HTTP (`204`, `401`, `403`, `404`, `429`, `456`, `458`, `465`, `512`, `513`, `520`, etc.)
  - Bascule instantanée **Proxy API** (`/api/stream`) ↔ **Direct** et bouton **URL VLC**
- **Proxy images avec cache** (`/api/image`) : évite les erreurs Mixed Content HTTP/HTTPS et hotlinking sur les jaquettes et logos
- **Transcodage audio FFmpeg optionnel** (`ffmpeg-worker/` + `/api/transcode`) :
  - Détecte les pistes audio non décodées par le navigateur (`E-AC-3` / `AC-3` / `DTS` sur les chaînes 4K)
  - Garde la vidéo intacte (`-c:v copy`) et transcode uniquement l'audio en **AAC stéréo 192 kbps** (`-c:a aac -b:a 192k -ac 2`)

## Architecture du projet

```text
IPTVweb/
├── app/
│   ├── api/
│   │   ├── image/route.ts        # Proxy images avec cache HTTP
│   │   ├── stalker/route.ts      # Proxy Stalker Portal (headers/cookies MAG250)
│   │   ├── stream/route.ts       # Proxy flux HLS (.m3u8 réécrit) & MPEG-TS
│   │   ├── transcode/route.ts    # Relais vers FFmpeg Worker ou FFmpeg local
│   │   └── xtream/route.ts       # Proxy Xtream Codes (player_api.php)
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── Dashboard.tsx             # Interface principale (Live, VOD, Séries, EPG, Replay)
│   ├── EpgView.tsx               # Guide des programmes TV
│   ├── LoginScreen.tsx           # Connexion Xtream Codes & Stalker Portal (MAC)
│   ├── MediaPoster.tsx           # Affichage posters/logos avec fallback propre
│   ├── ReplayView.tsx            # Replay / Catch-up TV
│   ├── SeriesView.tsx            # Catalogue Séries, saisons et épisodes
│   ├── VideoPlayer.tsx           # Lecteur HLS / MPEG-TS / HTML5 + HUD télémétrie
│   └── VodView.tsx               # Catalogue Films (VOD)
├── ffmpeg-worker/                # Micro-service Docker Node.js + FFmpeg (optionnel)
│   ├── Dockerfile
│   ├── package.json
│   ├── README.md
│   └── server.mjs
├── lib/
│   └── iptv/
│       ├── http-status.ts        # Dictionnaire des codes HTTP IPTV
│       ├── provider-factory.ts   # Factory IPTVProvider
│       ├── stalker-provider.ts   # Implémentation Stalker Portal / MAG250
│       ├── types.ts              # Interface Adapter IPTVProvider
│       └── xtream-provider.ts    # Implémentation Xtream Codes API
└── store/
    └── use-iptv-store.ts         # État global Zustand + persistance localStorage
```

## Installation & Démarrage en local

```bash
# 1. Installer les dépendances
npm install

# 2. Lancer le serveur de développement
npm run dev
```

Ouvrir ensuite [http://localhost:3000](http://localhost:3000).

## Build de production

```bash
npx tsc --noEmit
npm run build
npm start
```

## Déploiement sur Vercel

1. Poussez le dépôt sur GitHub.
2. Importez le projet sur [vercel.com/new](https://vercel.com/new).
3. *(Optionnel)* Pour le transcodage audio **E-AC-3 / AC-3 → AAC 2.0** sur Vercel, déployez le dossier `ffmpeg-worker/` sur un VPS/Docker (voir [ffmpeg-worker/README.md](ffmpeg-worker/README.md)) et configurez dans Vercel :
   - `FFMPEG_WORKER_URL=https://votre-worker.exemple.com`
   - `FFMPEG_WORKER_SECRET=votre-secret` *(si défini sur le worker)*

> **Note sur les portails Stalker derrière Cloudflare** : certains portails Stalker bloquent les IP de datacenters (Vercel/AWS) avec une erreur `HTTP 520` ou `403`. Dans ce cas, utilisez l'application en local (`npm run dev`) ou en auto-hébergement sur votre propre réseau.
