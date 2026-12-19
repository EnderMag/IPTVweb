export interface HttpStatusDetail {
  code: number;
  title: string;
  description: string;
}

const HTTP_STATUS_MAP: Record<number, Omit<HttpStatusDetail, "code">> = {
  200: {
    title: "OK",
    description: "Requête réussie, mais le flux vidéo n'a pas pu être décodé.",
  },
  204: {
    title: "Pas de contenu",
    description:
      "Le serveur a traité la requête avec succès mais n'a retourné aucun contenu (flux vide : ni vidéo ni son).",
  },
  301: {
    title: "Déplacé définitivement",
    description: "L'URL du flux a été redirigée de façon permanente.",
  },
  302: {
    title: "Trouvé (Redirection)",
    description: "Le flux redirige vers une autre adresse.",
  },
  401: {
    title: "Non autorisé",
    description: "Jeton de lecture invalide, expiré ou identifiants refusés.",
  },
  403: {
    title: "Interdit",
    description:
      "Accès refusé par le serveur (bannissement temporaire ou permanent).",
  },
  404: {
    title: "Introuvable",
    description:
      "Le serveur ne possède pas ou plus ce flux sur son serveur.",
  },
  407: {
    title: "Authentification du proxy requise",
    description: "Le proxy intermédiaire exige une authentification.",
  },
  429: {
    title: "Trop de requêtes",
    description:
      "Ban court (quelques secondes) dû à trop de requêtes simultanées.",
  },
  456: {
    title: "Géoprotection",
    description: "Ce flux est bloqué dans votre zone géographique.",
  },
  458: {
    title: "Flux déjà utilisé",
    description:
      "Le flux est actif ailleurs : limite de connexions simultanées atteinte.",
  },
  465: {
    title: "Géoprotection",
    description: "Ce flux est bloqué dans votre zone géographique.",
  },
  500: {
    title: "Erreur interne du serveur",
    description: "Le serveur IPTV a rencontré une erreur interne.",
  },
  503: {
    title: "Service indisponible",
    description: "Le serveur IPTV est temporairement surchargé ou en maintenance.",
  },
  512: {
    title: "Spécifique au panneau",
    description:
      "Le serveur indique que ce flux est introuvable ou indisponible sur le panneau.",
  },
  513: {
    title: "Spécifique au panneau",
    description: "Erreur interne côté panneau IPTV pour ce flux.",
  },
  520: {
    title: "Erreur inconnue",
    description: "Réponse inattendue ou erreur inconnue du serveur / CDN.",
  },
};

export function getHttpStatusDetail(code?: number | null): HttpStatusDetail | null {
  if (!code || !Number.isFinite(code)) return null;
  const entry = HTTP_STATUS_MAP[code];
  if (entry) {
    return { code, ...entry };
  }
  return {
    code,
    title: `Erreur HTTP ${code}`,
    description: "Le serveur IPTV a renvoyé une erreur lors de la récupération du flux.",
  };
}
