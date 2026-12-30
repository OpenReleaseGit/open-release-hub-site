import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.ts";
const file = join(ROOT, "dist/manifest.json");
const manifest: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
export function asset(name: string, optional?: false): string;
export function asset(name: string, optional: true): string | undefined;
export function asset(name: string, optional = false) {
  if (!manifest[name] && !optional) throw new Error("Run `bun run build` before starting the server.");
  return manifest[name] && `/dist/${manifest[name]}`;
}
