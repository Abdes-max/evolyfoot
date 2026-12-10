import { signIn } from "react-native-credentials-manager";

export type SavedLogin = { username: string; password: string };

/**
 * Propose les identifiants evolyfoot.com enregistrés (Google, Bitwarden, 1Password…) via le
 * gestionnaire d'identifiants d'Android. Android relie l'appli au site grâce à
 * evolyfoot.com/.well-known/assetlinks.json : l'utilisateur n'a rien à configurer.
 * Renvoie null si l'utilisateur ferme la fenêtre ou si aucun identifiant n'est enregistré.
 */
export async function pickSavedLogin(): Promise<SavedLogin | null> {
  try {
    const credential = await signIn(["password"], {});
    if (credential?.type === "password" && credential.username && credential.password) {
      return { username: credential.username, password: credential.password };
    }
  } catch {
    // Aucun identifiant, fenêtre fermée ou Android trop ancien : les champs restent utilisables.
  }
  return null;
}
