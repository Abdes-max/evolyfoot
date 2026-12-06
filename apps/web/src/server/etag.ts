import { createHash } from "node:crypto";

// Empreinte des réponses lues souvent (équipe avec son logo, effectif, observations…) : le navigateur garde sa copie et
// la revalide ; si rien n'a changé, le serveur répond 304 sans renvoyer le contenu. `private, no-cache` : la copie
// n'est jamais réutilisée sans demander au serveur, et jamais par un cache partagé.
export async function withEtag(request: Request, response: Response): Promise<Response> {
  if (request.method !== "GET" || response.status !== 200) {
    return response;
  }
  const body = await response.arrayBuffer();
  const etag = `W/"${createHash("sha1").update(new Uint8Array(body)).digest("base64url")}"`;
  const headers = new Headers(response.headers);
  headers.set("ETag", etag);
  headers.set("Cache-Control", "private, no-cache");
  const known = request.headers.get("if-none-match");
  if (known && known.split(",").some((value) => value.trim() === etag)) {
    headers.delete("Content-Type");
    headers.delete("Content-Length");
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { status: 200, headers });
}
