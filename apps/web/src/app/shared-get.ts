// Lecture partagée : quand plusieurs composants d'une même page demandent la même adresse en même temps (équipe,
// session, notifications…), une seule requête part et chacun reçoit sa propre copie de la réponse. Rien n'est gardé
// une fois la réponse arrivée : un appel suivant repart vers le serveur, donc aucune donnée périmée.
const pending = new Map<string, Promise<Response>>();

export function sharedGet(url: string): Promise<Response> {
  let request = pending.get(url);
  if (!request) {
    request = fetch(url);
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
