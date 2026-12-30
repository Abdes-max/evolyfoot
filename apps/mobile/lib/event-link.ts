// Lien web de la fiche d’un événement (réponse à une convocation) → écran de l’appli Coach.
export function eventRouteForLink(link: string): string | null {
  const competition = link.match(/^\/match\/(tournois|plateaux)\/([^/?#]+)/);
  if (competition) return `/competition/${competition[2]}?kind=${competition[1] === "tournois" ? "tournament" : "plateau"}`;
  const match = link.match(/^\/match\/([^/?#]+)/)?.[1];
  if (match) return `/match/${match}`;
  const session = link.match(/^\/session\/([^/?#]+)/)?.[1];
  return session ? `/seance/${session}` : null;
}
