// The human's own model (Ollama) reached through a temporary tunnel.
// The address changes whenever the tunnel restarts, so the Reflect panel lets
// the human edit it; the server only ever calls hosts on this tunnel allowlist.
export const DEFAULT_LOCAL_ENDPOINT = 'https://35edd4af989f79.app.lhr.life';
export const LOCAL_MODEL = 'llama3:latest';
const TUNNEL_HOSTS = /\.(lhr\.life|localhost\.run|ngrok-free\.app|ngrok\.app|ngrok\.io|trycloudflare\.com|loca\.lt)$/i;

export function normalizeLocalEndpoint(raw: string | undefined | null): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (!TUNNEL_HOSTS.test(url.hostname)) return null;
  return url.origin;
}
