import { gzipSync } from "node:zlib";
import { sha256 } from "./crypto.ts";

export interface Cached { body: Uint8Array; gz: Uint8Array; etag: string; type: string; status: number }
const pages = new Map<string, Cached>();
export const bust = () => pages.clear();
export const lookup = (path: string) => pages.get(path);
export function remember(path: string, text: string, type: string, status = 200, keep = true): Cached {
  const body = new TextEncoder().encode(text);
  const c = { body, gz: gzipSync(body, { level: 6 }), etag: `"${sha256(text).slice(0, 20)}"`, type, status };
  if (keep) { if (pages.size > 500) pages.clear(); pages.set(path, c); }
  return c;
}
