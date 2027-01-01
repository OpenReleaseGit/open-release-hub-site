import { gzipSync } from "node:zlib";
import { sha256 } from "./crypto.ts";

export interface Cached { body: Uint8Array; gz: Uint8Array; etag: string; type: string; status: number }
const pages = new Map<string, Cached>();
let turn = 0;
/** Which version of the data a page is being made from. Take it before reading anything. */
export const moment = () => turn;
export const bust = () => { turn++; pages.clear(); };
export const lookup = (path: string) => pages.get(path);
export function remember(path: string, text: string, type: string, status = 200, from = turn): Cached {
  const body = new TextEncoder().encode(text);
  const c = { body, gz: gzipSync(body, { level: 6 }), etag: `"${sha256(text).slice(0, 20)}"`, type, status };
  if (from === turn) { // something changed while this was being made, so show it once but don't keep it
    if (pages.size > 500) pages.clear(); pages.set(path, c); }
  return c;
}
