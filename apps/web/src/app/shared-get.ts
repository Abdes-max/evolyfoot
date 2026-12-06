// Lecture partagée : quand plusieurs composants d'une même page demandent la même adresse en même temps (équipe,
// session, notifications…), une seule requête part et chacun reçoit sa propre copie de la réponse. Une fois la réponse
// arrivée, l'appel suivant repart vers le serveur : aucune donnée périmée.
//
// Seule exception : une session *ouverte* reste réutilisable quelques secondes. AuthGate la vérifie avant d'afficher la
// page, puis chaque page la redemande pour charger ses données : sans cette réutilisation, le chargement des données
// attendait un second aller-retour. Une réponse « non connecté » n'est jamais réutilisée (sinon, juste après une
// inscription ou une invitation acceptée, on serait renvoyé à la connexion), et la connexion, l'inscription et la
// déconnexion vident cette mémoire (forgetSharedGets).
const pending = new Map<string, Promise<Response>>();
const reusable = new Map<string, { response: Response; at: number }>();

const sessionUrl = "/api/auth/session";
export const sessionReuseMs = 5_000;

export function forgetSharedGets(): void {
  reusable.clear();
}

async function rememberOpenSession(url: string, response: Response): Promise<void> {
  if (url !== sessionUrl || !response.ok) {
    return;
  }
  const body = await response
    .clone()
    .json()
    .catch(() => null);
  if (body && typeof body.role === "string") {
    reusable.set(url, { response, at: Date.now() });
  }
}

export function sharedGet(url: string): Promise<Response> {
  const known = reusable.get(url);
  if (known) {
    if (Date.now() - known.at < sessionReuseMs) {
      return Promise.resolve(known.response.clone());
    }
    reusable.delete(url);
  }
  let request = pending.get(url);
  if (!request) {
    const started = fetch(url);
    request = started.then(async (response) => {
      await rememberOpenSession(url, response);
      return response;
    });
    pending.set(url, request);
    const forget = () => {
      if (pending.get(url) === request) {
        pending.delete(url);
      }
    };
    request.then(forget, forget);
  }
  return request.then((response) => response.clone());
}
