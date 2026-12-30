export type Creds = Record<string, string>;
export interface Outgoing { text: string; link?: string; title?: string; description?: string; image?: string; key: string }
export interface Mention { id: string; author: string; authorId: string; text: string; url?: string; at?: string; meta?: Record<string, unknown> }
export interface Field { key: string; label: string; secret?: boolean; help?: string; optional?: boolean; value?: string }
export interface Platform {
  id: string; name: string; limit: number; about: string; docs: string; fields: Field[];
  /** Links are added to the text unless the platform takes them separately. */
  linkSeparate?: boolean; needsImage?: boolean;
  verify(c: Creds): Promise<string>;
  post?(c: Creds, o: Outgoing): Promise<{ id: string; url?: string }>;
  mentions?(c: Creds, cursor: string | null): Promise<{ items: Mention[]; cursor: string | null }>;
  reply?(c: Creds, m: Mention, text: string, key: string): Promise<{ id: string; url?: string }>;
}
/** `sent` is false only when the platform clearly refused, so a retry can't post twice. */
export class SocialError extends Error { constructor(msg: string, public sent: "no" | "unknown" = "no", public retry = false) { super(msg); } }

export async function call(name: string, url: string, init: RequestInit = {}): Promise<{ data: any; headers: Headers }> {
  let res: Response;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(25_000), redirect: "manual" }); }
  catch { throw new SocialError(`${name} didn't answer in time.`, init.method && init.method !== "GET" ? "unknown" : "no"); }
  const raw = await res.text();
  let data: any = raw; try { data = JSON.parse(raw); } catch {}
  if (res.ok) return { data, headers: res.headers };
  const why = data?.error?.message ?? data?.detail ?? data?.message ?? data?.description ?? (typeof data?.error === "string" ? data.error : "") ?? "";
  const gateway = res.status >= 500;
  throw new SocialError(`${name} answered ${res.status}${why ? `: ${String(why).slice(0, 220)}` : ""}`, gateway && init.method === "POST" ? "unknown" : "no", res.status === 429);
}
export const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
export const withLink = (o: Outgoing) => (o.link && !o.text.includes(o.link) ? `${o.text}\n\n${o.link}` : o.text);
export const site = (s: string) => { const u = new URL(/^https?:/.test(s) ? s : `https://${s}`); return u.origin + u.pathname.replace(/\/+$/, ""); };
