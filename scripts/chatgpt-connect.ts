/**
 * Connect ChatGPT for a hub that runs on a server.
 *   bun scripts/chatgpt-connect.ts --host-id <id from Settings> [--out chatgpt.json]
 * Then upload the file in the hub, under Settings. Self-contained: opens no database.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const given = arg("--host-id"), host = given && !given.startsWith("urn:") ? `urn:uuid:${given}` : given, out = arg("--out") ?? "chatgpt.json";
if (!host) { console.error("Add --host-id with the ID shown in the hub under Settings."); process.exit(1); }
const ISS = "https://auth.openai.com", RES = "https://api.openai.com/v1", PLAN = "chatgpt.tokens.use.direct", PORT = 1455;
const rnd = (n: number) => randomBytes(n).toString("base64url");
const state = rnd(24), nonce = rnd(24), verifier = rnd(48), redirect = `http://127.0.0.1:${PORT}/auth/callback`;
const url = `${ISS}/api/accounts/authorize?${new URLSearchParams({ client_id: "dynamic_agent_client", agent_name_hint: "OpenReleaseHub", ext_agent_host_id: host, response_type: "code", redirect_uri: redirect,
  scope: `openid profile email offline_access resource.invoke ${PLAN}`, resource: RES, state, nonce, code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url") })}`;
const server = Bun.serve({ hostname: "127.0.0.1", port: PORT, async fetch(req) {
  const u = new URL(req.url);
  if (u.pathname !== "/auth/callback") return new Response("Not found", { status: 404 });
  try {
    const q = u.searchParams, clientId = q.get("client_id");
    if (q.get("state") !== state) throw new Error("This sign-in doesn't match. Run the command again.");
    if (q.get("error") || !clientId) throw new Error(`Sign-in stopped: ${q.get("error") ?? "no client ID"}`);
    const res = await fetch(`${ISS}/api/accounts/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: q.get("code") ?? "", redirect_uri: redirect, client_id: clientId, code_verifier: verifier, resource: RES }) });
    const t = await res.json() as any;
    if (!res.ok) throw new Error(`OpenAI answered ${res.status}`);
    const { payload } = await jwtVerify(t.id_token, createRemoteJWKSet(new URL(`${ISS}/.well-known/jwks.json`)), { issuer: ISS, audience: clientId });
    if (payload.nonce !== nonce) throw new Error("The response didn't match this sign-in.");
    const scopes = String(t.scope ?? "").split(" ");
    if (!scopes.includes(PLAN)) throw new Error("Using your ChatGPT plan wasn't approved. Run the command again and allow it.");
    writeFileSync(out, JSON.stringify({ client_id: clientId, host_id: host, sub: payload.sub, email: payload.email, name: payload.name, scopes, access_token: t.access_token, refresh_token: t.refresh_token, id_token: t.id_token, expires_at: Date.now() + (t.expires_in ?? 3600) * 1000 }), { mode: 0o600 });
    console.log(`\nConnected ${payload.email ?? ""}. Upload ${out} in the hub under Settings, then delete it here.`);
    setTimeout(() => { server.stop(); process.exit(0); }, 300);
    return new Response("Connected. You can close this tab.");
  } catch (e) { console.error((e as Error).message); return new Response((e as Error).message, { status: 400 }); }
} });
console.log(`Open this link and sign in:\n\n${url}\n`);
