export type SavedLogin = { username: string; password: string };

/** iPhone et web : la saisie automatique des champs suffit (domaine associé evolyfoot.com). */
export async function pickSavedLogin(): Promise<SavedLogin | null> {
  return null;
}
