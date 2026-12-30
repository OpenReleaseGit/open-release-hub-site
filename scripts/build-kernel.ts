/** Compiles kernel/blood to kernel/blood.wasm. Needs the Blood compiler, Clang and wasm-ld: https://blood-lang.org */
import { join } from "node:path";
if (!Bun.which("blood")) { console.error("Blood isn't installed. See https://blood-lang.org, then run this again. The site works without it."); process.exit(1); }
const cwd = join(import.meta.dir, "../kernel/blood"), out = join(import.meta.dir, "../kernel/blood.wasm");
for (const cmd of [["blood", "check", "."], ["blood", "build", "openrelease.cubes.step", "-o", out, "--cdylib", "--target", "wasm32-unknown-unknown"], ["bun", "test", join(import.meta.dir, "../test/kernel.test.ts")]]) {
  const r = Bun.spawnSync(cmd, { cwd: cmd[0] === "bun" ? join(import.meta.dir, "..") : cwd, stdio: ["inherit", "inherit", "inherit"] });
  if (r.exitCode) process.exit(r.exitCode ?? 1);
}
console.log("Built and checked against the TypeScript kernel. Now run `bun run build`.");
