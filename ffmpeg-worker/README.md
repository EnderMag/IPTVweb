# StreamPulse FFmpeg Audio Worker

Micro-service léger (Node.js + FFmpeg) qui garde la vidéo intacte (`-c:v copy`, zéro charge CPU sur la 4K HEVC/H.264) et transcode uniquement l'audio (E-AC-3 / AC-3 / DTS 5.1) en **AAC stéréo 192 kbps** (`-c:a aac -b:a 192k -ac 2`) dans un flux fMP4 lisible par tous les navigateurs.

## Déploiement rapide (Docker / VPS / Railway / Fly.io / Render)

```bash
cd ffmpeg-worker
docker build -t streampulse-ffmpeg .
docker run -d -p 8080:8080 --name ffmpeg-worker streampulse-ffmpeg
```

## Configuration dans StreamPulse (Vercel)

Ajoutez la variable d'environnement suivante dans Vercel (ou `.env.local`) :

```env
FFMPEG_WORKER_URL=https://votre-worker.exemple.com
# Optionnel : si vous définissez TRANSCODE_SECRET sur le worker
FFMPEG_WORKER_SECRET=votre-secret
```

Vous pouvez aussi saisir l'URL du worker directement dans les paramètres du lecteur dans l'interface web.
