// Association entre evolyfoot.com et les applis Coach / Player : permet aux gestionnaires de mots
// de passe (Trousseau iCloud, Bitwarden, Google…) de proposer les identifiants evolyfoot.com dans
// le champ de connexion des applis. Uniquement les identifiants : aucun lien du site ne s'ouvre
// dans les applis (pas d'« applinks » ni de « handle_all_urls »).

// Team ID du compte Apple Developer (public : il préfixe l'identifiant de chaque appli).
const appleTeamId = "X6FP9HU9G9";

export const mobileApps = [
  {
    bundleId: "com.evolyfoot.coach",
    // Empreinte SHA-256 de la clé de signature d'application Google Play (Play Console →
    // Intégrité de l'application → Signature d'application).
    playSigningSha256: "1E:AD:30:DE:84:16:63:90:20:00:C3:A5:B2:DD:A4:36:E5:79:5E:39:F0:89:EF:76:C3:DF:56:EF:DE:65:EF:25",
  },
  {
    bundleId: "com.evolyfoot.player",
    playSigningSha256: "35:E5:08:26:17:CE:46:6B:85:F7:88:7B:2A:81:22:0B:99:2D:5E:FD:06:CB:4A:10:AE:B7:E6:D2:FA:5D:8B:F4",
  },
] as const;

export function appleAppSiteAssociation() {
  return { webcredentials: { apps: mobileApps.map((app) => `${appleTeamId}.${app.bundleId}`) } };
}

export function assetLinks() {
  return mobileApps.map((app) => ({
    relation: ["delegate_permission/common.get_login_creds"],
    target: { namespace: "android_app", package_name: app.bundleId, sha256_cert_fingerprints: [app.playSigningSha256] },
  }));
}
