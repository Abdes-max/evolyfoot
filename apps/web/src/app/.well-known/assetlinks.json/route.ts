import { assetLinks } from "../app-links";

// Digital Asset Links : même rôle qu'apple-app-site-association, côté Android.
export const dynamic = "force-static";

export function GET() {
  return Response.json(assetLinks());
}
