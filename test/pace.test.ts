import { expect, test } from "bun:test";
import { LEVELS, makePace } from "../client/stage.ts";
const last = LEVELS.length - 1;
/** Runs for so many seconds on a machine that needs `cost` seconds a frame at each level. */
const run = (pace: ReturnType<typeof makePace>, seconds: number, cost: (level: number) => number) => { let changes = 0; for (let t = 0; t < seconds;) { const raw = cost(pace.level); t += raw; if (pace.tick(raw)) changes++; } return changes; };
test("a fast machine keeps everything", () => { const p = makePace(); expect(run(p, 60, () => 1 / 60)).toBe(0); expect(p.level).toBe(0); });
test("a slow machine gives up just enough, and settles", () => { const p = makePace(), cost = (l: number) => (l < 2 ? .03 : 1 / 60); run(p, 60, cost); expect(run(p, 240, cost)).toBeLessThan(8); expect(p.level).toBeLessThanOrEqual(2); });
test("a very slow machine gets to the bottom within seconds", () => { const p = makePace(); run(p, 8, () => .15); expect(p.level).toBe(last); });
test("a browser that holds itself at 30 frames isn't blurred for it", () => { const p = makePace(); run(p, 30, () => 1 / 30); expect(p.level).toBe(1); expect(run(p, 60, () => 1 / 30)).toBe(0); });
test("sharpness comes back once the machine is free again", () => { const p = makePace(); run(p, 8, () => .15); run(p, 90, () => 1 / 60); expect(p.level).toBe(0); });
test("one stall changes nothing", () => { const p = makePace(); run(p, 2, () => 1 / 60); for (const stall of [.9, .2, .1]) p.tick(stall); run(p, 2, () => 1 / 60); expect(p.level).toBe(0); });
