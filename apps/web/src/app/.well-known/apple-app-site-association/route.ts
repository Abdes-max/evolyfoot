import { appleAppSiteAssociation } from "../app-links";

// Lu par Apple (sans extension, servi en JSON) pour autoriser le remplissage des mots de passe
// evolyfoot.com dans les applis iOS.
export const dynamic = "force-static";

export function GET() {
  return Response.json(appleAppSiteAssociation());
}
