import type { IPTVProvider, ProviderCredentials } from "./types";
import { XtreamCodesProvider } from "./xtream-provider";

export function createIPTVProvider(
  credentials: ProviderCredentials
): IPTVProvider {
  switch (credentials.provider) {
    case "xtream":
      return new XtreamCodesProvider(credentials);
    default:
      throw new Error(
        `Provider non supporté : ${(credentials as { provider: string }).provider}`
      );
  }
}
