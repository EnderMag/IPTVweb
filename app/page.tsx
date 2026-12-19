"use client";

import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useIPTVStore } from "@/store/use-iptv-store";
import { LoginScreen } from "@/components/LoginScreen";
import { Dashboard } from "@/components/Dashboard";

export default function HomePage() {
  const { hasHydrated, credentials, accountInfo, isLoading, restoreSession } =
    useIPTVStore();

  useEffect(() => {
    if (hasHydrated && credentials && !accountInfo) {
      restoreSession();
    }
  }, [hasHydrated, credentials, accountInfo, restoreSession]);

  if (!hasHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (!accountInfo) {
    if (credentials && isLoading) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-zinc-950 text-zinc-400">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
          <p className="text-sm">Reconnexion au serveur IPTV...</p>
        </div>
      );
    }
    return <LoginScreen />;
  }

  return <Dashboard />;
}
