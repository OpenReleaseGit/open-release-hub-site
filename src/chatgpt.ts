/**
 * Sign in with ChatGPT, OpenAI's open-source flow: the hub registers itself on first sign-in and
 * then runs AI requests on the admin's own ChatGPT plan. https://developers.openai.com/siwc
 *
 * OpenAI only returns to http://127.0.0.1 in this flow. On your own computer that is the hub, so the
 * button in Settings does it all. On a server nothing answers there, so the admin pastes the address
 * their browser ended on, and the server finishes the sign-in with the secrets it kept. The other way
 * is OpenAI's documented one: sign in with `bun run chatgpt:connect` at home and upload the file.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createHash } from "node:crypto";
import { modelName, ownModel, type Job } from "./jobs.ts";
import { getSecret, setSecret, setting, setSetting, log } from "./db.ts";
import { token } from "./crypto.ts";
import { BASE_URL, OPENAI_CLIENT_ID, OPENAI_CLIENT_SECRET, PORT } from "./config.ts";

const ISSUER = process.env.OPENAI_ISSUER ?? "https://auth.openai.com";
const API = process.env.OPENAI_API ?? "https://api.openai.com/v1";
const RESOURCE = "https://api.openai.com/v1";
export const PLAN_SCOPE = "chatgpt.tokens.use.direct";
export const CALLBACK_PATH = "/auth/callback";
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`));

export interface Credentials { client_id: string; host_id: string; sub: string; email?: string; name?: string; scopes: string[]; access_token: string; refresh_token: string; id_token: string; expires_at: number }
export interface Attempt { state: string; nonce: string; verifier: string; redirect: string; clientId: string; purpose: "link" | "login"; at: number; adminId?: number }

/** OpenAI takes a UUID as a host ID only in its URN form, and refuses a bare one. Early installs saved it bare. */
export async function hostId() {
  const saved = setting("chatgpt_host"), id = saved.startsWith("urn:") ? saved : `urn:uuid:${saved || crypto.randomUUID()}`;
  if (id !== saved) await setSetting("chatgpt_host", id);
  return id;
}
export const isLoopback = /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(BASE_URL);
export const hasWebsiteClient = !!(OPENAI_CLIENT_ID && OPENAI_CLIENT_SECRET);

export function beginAuth(o: { purpose: "link" | "login"; host: string; clientId?: string; redirect: string; website?: boolean; adminId?: number }): { url: string; attempt: Attempt } {
  const attempt: Attempt = { state: token(24), nonce: token(24), verifier: token(48), redirect: o.redirect, clientId: o.clientId || "dynamic_agent_client", purpose: o.purpose, at: Date.now(), adminId: o.adminId };
  const q = new URLSearchParams({ client_id: attempt.clientId, response_type: "code", redirect_uri: o.redirect, state: attempt.state, nonce: attempt.nonce,
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"), scope: "openid profile email" });
  if (!o.website) {
    q.set("scope", `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`);
    q.set("resource", RESOURCE); q.set("ext_agent_host_id", o.host);
    if (!o.clientId) q.set("agent_name_hint", "OpenReleaseHub");
  }
  return { url: `${ISSUER}/api/accounts/authorize?${q}`, attempt };
}
export const redirectUri = (website: boolean) => (website ? BASE_URL : `http://127.0.0.1:${PORT}`) + CALLBACK_PATH;

export async function finishAuth(a: Attempt, query: URLSearchParams, host: string): Promise<Credentials> {
  if (query.get("error")) throw new Error(query.get("error") === "access_denied" ? "ChatGPT sign-in was cancelled." : `ChatGPT sign-in failed: ${query.get("error")}`);
  if (query.get("state") !== a.state || Date.now() - a.at > 10 * 60_000) throw new Error("That sign-in expired. Start again.");
  const issued = query.get("client_id") ?? undefined;
  const fresh = a.clientId === "dynamic_agent_client";
  if (fresh && !issued) throw new Error("OpenAI didn't return a client ID. Start again.");
  if (!fresh && issued && issued !== a.clientId) throw new Error("OpenAI returned a different client ID, so the sign-in was refused.");
  const clientId = fresh ? issued! : a.clientId;
  const website = hasWebsiteClient && clientId === OPENAI_CLIENT_ID;
  const body = new URLSearchParams({ grant_type: "authorization_code", code: query.get("code") ?? "", redirect_uri: a.redirect, client_id: clientId, code_verifier: a.verifier });
  if (!website) body.set("resource", RESOURCE);
  const t = await tokenCall(body, website ? { authorization: `Basic ${btoa(`${OPENAI_CLIENT_ID}:${OPENAI_CLIENT_SECRET}`)}` } : {});
  const { payload } = await jwtVerify(t.id_token, jwks, { issuer: ISSUER, audience: clientId });
  if (payload.nonce !== a.nonce) throw new Error("The sign-in response didn't match this request.");
  return { client_id: clientId, host_id: host, sub: payload.sub!, email: payload.email as string, name: payload.name as string, scopes: String(t.scope ?? "").split(" "),
    access_token: t.access_token ?? "", refresh_token: t.refresh_token ?? "", id_token: t.id_token, expires_at: Date.now() + (t.expires_in ?? 3600) * 1000 };
}
class AuthGone extends Error {}
async function tokenCall(body: URLSearchParams, headers: Record<string, string> = {}): Promise<any> {
  const res = await fetch(`${ISSUER}/api/accounts/oauth/token`, { method: "POST", signal: AbortSignal.timeout(20_000), headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body });
  const data = await res.json().catch(() => ({})) as any;
  if (res.ok) return data;
  const code = typeof data.error === "string" ? data.error : data.error?.code ?? "";
  if (/^(invalid_grant|invalid_refresh_token|token_expired|refresh_token_(expired|invalidated|reused))$/.test(code)) throw new AuthGone("The ChatGPT connection has expired. Connect it again in Settings.");
  throw new Error(`OpenAI sign-in answered ${res.status}${code ? ` (${code})` : ""}. Try again shortly.`);
}

export function connection(): Credentials | undefined { const s = getSecret("chatgpt"); return s ? JSON.parse(s) : undefined; }
export async function saveConnection(c: Credentials) {
  if (!c.scopes.includes(PLAN_SCOPE) || !c.access_token) throw new Error("ChatGPT sign-in worked, but using your plan wasn't approved. Connect again and allow it.");
  await setSecret("chatgpt", JSON.stringify(c)); await setSetting("chatgpt_error", "");
}
/** The reply to a sign-in, from the address the browser ended on. Undefined when it isn't that address. */
export function pastedReply(text: string): URLSearchParams | undefined {
  const at = text.indexOf("?"), q = new URLSearchParams(at < 0 ? "" : text.slice(at + 1).split("#")[0]!.trim());
  return q.get("state") && (q.get("code") || q.get("error")) ? q : undefined;
}
/** Read a chatgpt.json made by `bun run chatgpt:connect`. */
export async function readFile(text: string): Promise<Credentials> {
  let c: any; try { c = JSON.parse(text); } catch {}
  const words = ["client_id", "host_id", "sub", "access_token", "refresh_token"];
  if (!c || !words.every(k => c[k] && typeof c[k] === "string") || !Array.isArray(c.scopes) || typeof c.expires_at !== "number") throw new Error("That isn't a chatgpt.json made by the connect command.");
  if (c.host_id !== (await hostId())) throw new Error("That file was made for a different server. Run the connect command shown here and upload the new file.");
  return c;
}
export async function disconnect() {
  const c = connection();
  await setSecret("chatgpt", "");
  if (c?.refresh_token) await fetch(`${ISSUER}/api/accounts/oauth/revoke`, { method: "POST", signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ token: c.refresh_token, token_type_hint: "refresh_token", client_id: c.client_id }) }).catch(() => {});
}

let refreshing: Promise<Credentials> | null = null; // refresh tokens rotate, so only one refresh may run
async function fresh(): Promise<Credentials | undefined> {
  const c = connection();
  if (!c) return;
  if (c.expires_at - Date.now() > 120_000) return c;
  return (refreshing ??= (async () => {
    try {
      const t = await tokenCall(new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.client_id, resource: RESOURCE }));
      const next = { ...c, access_token: t.access_token, refresh_token: t.refresh_token ?? c.refresh_token, id_token: t.id_token ?? c.id_token, expires_at: Date.now() + (t.expires_in ?? 3600) * 1000 };
      await setSecret("chatgpt", JSON.stringify(next));
      return next;
    } catch (e) {
      if (e instanceof AuthGone) { await setSecret("chatgpt", ""); await setSetting("chatgpt_error", e.message); await log("ChatGPT", e.message, "error"); }
      throw e;
    }
  })().finally(() => { refreshing = null; }));
}
async function bearer() {
  const c = await fresh();
  if (c) return c.access_token;
  const key = apiKey();
  if (key) return key;
  throw new Error("Connect ChatGPT in Settings to use AI.");
}
/** Only something shaped like a key: a browser can fill this box with a saved password, which must never be sent anywhere. */
export const apiKey = () => { const k = getSecret("openai_key"); return k?.startsWith("sk") ? k : ""; };
export const aiReady = () => !!(getSecret("chatgpt") || apiKey());

export async function listModels(): Promise<{ slug: string; name: string }[]> {
  const res = await fetch(`${API}/models`, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${await bearer()}` } });
  if (!res.ok) throw new Error(`OpenAI answered ${res.status} while listing models.`);
  const d = await res.json() as any;
  if (d.models) return d.models.filter((m: any) => m.visibility === "list").map((m: any) => ({ slug: m.slug, name: m.display_name ?? m.slug }));
  return (d.data ?? []).filter((m: any) => /^gpt-/.test(m.id) && !/audio|image|realtime|transcribe|tts|search/.test(m.id)).map((m: any) => ({ slug: m.id, name: m.id }));
}
async function model(job?: Job) {
  const chosen = (job && ownModel(job)) || modelName(setting("model"));
  if (chosen) return chosen;
  const first = (await listModels())[0]?.slug;
  if (!first) throw new Error("Your ChatGPT account offers no models here. Pick one in Settings.");
  await setSetting("model", first);
  return first;
}
const PLAN_ERRORS: Record<string, string> = {
  subscription_sharing_usage_limit_exceeded: "Your ChatGPT plan's limit for this app is used up. Raise it in ChatGPT settings or wait for it to reset.",
  subscription_sharing_usage_unavailable: "ChatGPT plan usage is briefly unavailable. Try again in a minute.",
  subscription_sharing_user_unavailable: "ChatGPT plan usage is briefly unavailable. Try again in a minute.",
  subscription_sharing_user_not_eligible: "This ChatGPT account can't share its plan with apps. It needs Plus or Pro.",
};
/** One request, streamed to the end. Anything other than a completed response is a failure. */
export async function ask(instructions: string, input: string, job?: Job): Promise<string> {
  const res = await fetch(`${API}/responses`, { method: "POST", signal: AbortSignal.timeout(180_000),
    headers: { authorization: `Bearer ${await bearer()}`, "content-type": "application/json" },
    body: JSON.stringify({ model: await model(job), instructions, input: [{ role: "user", content: [{ type: "input_text", text: input }] }], store: false, stream: true }) });
  if (!res.ok || !res.body) {
    const d = await res.json().catch(() => ({})) as any;
    throw new Error(PLAN_ERRORS[d.error?.code] ?? `OpenAI answered ${res.status}: ${d.error?.message ?? "no details"}`);
  }
  let buf = "", text = "", done = false;
  const dec = new TextDecoder();
  for await (const chunk of res.body as any as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true }).replace(/\r/g, "");
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const data = buf.slice(0, i).split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("\n");
      buf = buf.slice(i + 2);
      if (!data || data === "[DONE]") continue;
      const ev = JSON.parse(data);
      if (ev.type === "response.output_text.delta") text += ev.delta;
      else if (ev.type === "response.completed") done = true;
      else if (ev.type === "response.failed" || ev.type === "error") { const er = ev.response?.error ?? ev.error ?? ev; throw new Error(PLAN_ERRORS[er.code] ?? er.message ?? "The AI request failed."); }
    }
  }
  if (!done) throw new Error("The AI answer was cut off. Try again.");
  return text.trim();
}
export async function askJson<T>(instructions: string, input: string, job?: Job): Promise<T> {
  const text = await ask(`${instructions}\n\nAnswer with one JSON object and nothing else.`, input, job);
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  try { return JSON.parse(text.slice(a, b + 1)); } catch { throw new Error("The AI answer wasn't in the expected format. Try again."); }
}
