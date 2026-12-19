"use client";

import { useState, type FormEvent } from "react";
import {
  Tv,
  Server,
  User,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Cpu,
} from "lucide-react";
import { useIPTVStore } from "@/store/use-iptv-store";

type LoginMode = "xtream" | "stalker";

export function LoginScreen() {
  const { login, isLoading, error, clearError, credentials } = useIPTVStore();

  const [mode, setMode] = useState<LoginMode>(
    credentials?.provider === "stalker" ? "stalker" : "xtream"
  );
  const [serverUrl, setServerUrl] = useState(credentials?.serverUrl ?? "");
  const [username, setUsername] = useState(
    credentials?.provider === "xtream" ? credentials.username : ""
  );
  const [password, setPassword] = useState(
    credentials?.provider === "xtream" ? credentials.password : ""
  );
  const [macAddress, setMacAddress] = useState(
    credentials?.provider === "stalker" ? credentials.macAddress : "00:1A:79:"
  );
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const handleMacChange = (val: string) => {
    const cleaned = val.toUpperCase().replace(/[^0-9A-F:]/g, "");
    setMacAddress(cleaned.slice(0, 17));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearError();
    if (!serverUrl.trim()) return;

    try {
      if (mode === "xtream") {
        if (!username.trim() || !password) return;
        await login(
          {
            provider: "xtream",
            serverUrl: serverUrl.trim(),
            username: username.trim(),
            password,
          },
          remember
        );
      } else {
        if (!macAddress.trim()) return;
        await login(
          {
            provider: "stalker",
            serverUrl: serverUrl.trim(),
            macAddress: macAddress.trim().toUpperCase(),
          },
          remember
        );
      }
    } catch {
      // Error is handled in store state
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-zinc-950 px-4 py-12">
      {/* Subtle OTT ambient glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-indigo-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 h-80 w-80 rounded-full bg-violet-600/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
            <Tv className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            StreamPulse IPTV
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Connectez-vous via Xtream Codes ou Portail Stalker (MAG)
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/80 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
          {/* Provider Switcher */}
          <div className="mb-6 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("xtream");
                clearError();
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "xtream"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Xtream Codes
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("stalker");
                clearError();
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "stalker"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Stalker Portal (MAC)
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="serverUrl"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
              >
                {mode === "xtream" ? "URL du serveur" : "URL du portail Stalker"}
              </label>
              <div className="relative">
                <Server className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="serverUrl"
                  type="text"
                  required
                  placeholder={
                    mode === "xtream"
                      ? "http://domain.com:8080"
                      : "http://portal.domain.com/server/load.php"
                  }
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/80 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            {mode === "xtream" ? (
              <>
                <div>
                  <label
                    htmlFor="username"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                  >
                    Nom d&apos;utilisateur
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="username"
                      type="text"
                      required
                      autoComplete="username"
                      placeholder="utilisateur"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950/80 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                  >
                    Mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950/80 py-2.5 pl-10 pr-11 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 transition hover:text-zinc-300"
                      aria-label={
                        showPassword
                          ? "Masquer le mot de passe"
                          : "Afficher le mot de passe"
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label
                  htmlFor="macAddress"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                >
                  Adresse MAC (MAG)
                </label>
                <div className="relative">
                  <Cpu className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="macAddress"
                    type="text"
                    required
                    placeholder="00:1A:79:XX:XX:XX"
                    value={macAddress}
                    onChange={(e) => handleMacChange(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/80 py-2.5 pl-10 pr-4 font-mono text-sm uppercase text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  Émulation MAG250 automatique (SN, Device ID 1 &amp; 2,
                  Signature, Handshake &amp; /server/load.php).
                </p>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500/30"
              />
              <span>Sauvegarder les identifiants dans le navigateur</span>
            </label>

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Connexion et chargement...</span>
                </>
              ) : (
                <span>Se connecter</span>
              )}
            </button>
          </form>

          <div className="mt-6 flex items-center gap-2 rounded-xl bg-zinc-950/60 px-3.5 py-2.5 text-xs text-zinc-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500/80" />
            <span>
              Les requêtes API transitent par le proxy Next.js pour éviter les
              erreurs CORS et Mixed Content.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
