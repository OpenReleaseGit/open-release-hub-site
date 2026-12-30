/**
 * One drawing per project, on a 100 x 100 grid. White areas become graphite cubes and lime areas
 * become glass cubes in the 3D scene; the same markup is the flat icon and the share image.
 */
const L = "#D2FF15", W = "#fff";
export const SYMBOL_RING = "M45 3 A47 47 0 1 0 97 55 H78 A28.3 28.3 0 1 1 45 22Z";
export const SYMBOL_ARROW = "M55 2H98V45H81V31L47 65 35 53 69 19H55Z";
const r = (x: number, y: number, w: number, h: number, f = W) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
const c = (x: number, y: number, q: number, f = W) => `<circle cx="${x}" cy="${y}" r="${q}" fill="${f}"/>`;
const ring = (x: number, y: number, q: number, s: number, f = W) => `<circle cx="${x}" cy="${y}" r="${q}" fill="none" stroke="${f}" stroke-width="${s}"/>`;
const p = (d: string, f = W) => `<path d="${d}" fill="${f}"/>`;
const line = (d: string, s: number, f = W) => `<path d="${d}" fill="none" stroke="${f}" stroke-width="${s}"/>`;

export const GLYPHS: Record<string, { label: string; svg: string }> = {
  symbol: { label: "OpenRelease icon", svg: p(SYMBOL_RING) + p(SYMBOL_ARROW, L) },
  manga: { label: "Comic page", svg: r(12, 4, 76, 34) + r(12, 45, 34, 51) + p("M53 45H88V72L53 64Z", L) + p("M53 71L88 79V96H53Z") },
  hole: { label: "Black hole", svg: `<ellipse cx="50" cy="50" rx="46" ry="13" fill="none" stroke="${L}" stroke-width="7" transform="rotate(-18 50 50)"/>` + ring(50, 50, 25, 9) },
  printer: { label: "Printer", svg: r(28, 4, 44, 22) + p("M8 32H92V74H78V58H22V74H8Z") + r(29, 65, 42, 31, L) },
  tv: { label: "TV with cameras", svg: p("M4 10H96V74H4ZM12 18V66H88V18Z") + r(18, 24, 29, 16, L) + r(53, 24, 29, 16) + r(18, 45, 29, 15) + r(53, 45, 29, 15) + r(30, 82, 40, 8) },
  van: { label: "Service truck", svg: p("M2 22H60V70H46A13 13 0 0 0 20 70H2Z") + p("M66 34H82L98 52V70H92A13 13 0 0 0 66 70Z", L) + c(33, 74, 10) + c(79, 74, 10) },
  camera: { label: "Camera", svg: p("M4 24H26L34 12H66L74 24H96V84H4ZM50 32A22 22 0 1 0 50 76A22 22 0 1 0 50 32Z") + c(50, 54, 15, L) },
  film: { label: "Film", svg: p("M6 10L92 2V20L6 28Z") + p("M6 34H94V96H6ZM40 48V82L70 65Z") + p("M43 53V77L64 65Z", L) },
  tide: { label: "Tide", svg: line("M4 28C16 12 28 12 38 28S62 44 72 28 90 14 97 20", 12) + line("M4 54C16 38 28 38 38 54S62 70 72 54 90 40 97 46", 12, L) + line("M4 80C16 64 28 64 38 80S62 96 72 80 90 66 97 72", 12) },
  weather: { label: "Weather", svg: c(66, 30, 22, L) + p("M24 90A20 20 0 0 1 22 50A27 27 0 0 1 72 56A17 17 0 0 1 76 90Z") },
  bolt: { label: "Power", svg: ring(50, 50, 42, 10) + p("M56 18L28 56H46L42 82L72 42H53Z", L) },
  parcel: { label: "Parcel", svg: p("M4 26L50 4L96 26V32H4Z") + r(4, 38, 38, 56) + r(58, 38, 38, 56) + r(45, 38, 10, 34, L) },
  yard: { label: "Containers", svg: r(4, 70, 42, 22) + r(52, 70, 44, 22) + r(4, 42, 42, 22) + r(52, 42, 44, 22, L) + r(26, 14, 44, 22) },
  ledger: { label: "Records", svg: p("M14 4H86V96H14ZM26 20V28H74V20ZM26 40V48H74V40ZM26 60V68H52V60Z") + r(62, 60, 14, 22, L) },
  envelope: { label: "Envelope", svg: p("M4 18H96L50 54Z", L) + p("M4 28L50 64L96 28V84H4Z") },
  speaker: { label: "Sound", svg: p("M4 36H24L50 12V88L24 64H4Z") + line("M62 34A22 22 0 0 1 62 66", 9, L) + line("M74 20A40 40 0 0 1 74 80", 9) },
  shield: { label: "Shield", svg: p("M50 2L92 16V50C92 74 74 90 50 98C26 90 8 74 8 50V16ZM50 16L22 26V50C22 66 34 77 50 84Z") + p("M54 18L80 27V50C80 65 69 75 54 81Z", L) },
  chat: { label: "Conversation", svg: p("M4 8H76V56H36L18 72V56H4Z") + p("M84 34H96V82H84V96L66 82H42V64H84Z", L) },
  home: { label: "Home", svg: p("M50 4L98 46H86V94H62V62H38V94H14V46H2Z") + r(42, 67, 16, 27, L) },
  code: { label: "Code", svg: p("M34 18L42 28L20 50L42 72L34 82L4 50Z") + p("M66 18L96 50L66 82L58 72L80 50L58 28Z") + p("M54 12L62 15L46 88L38 85Z", L) },
};
/** Used until someone picks one: guesses from the project's own words. */
export function guessGlyph(text: string): string {
  const t = text.toLowerCase();
  const hints: [RegExp, string][] = [[/torrent/, "hole"], [/manga|comic|anime/, "manga"], [/print/, "printer"], [/android tv|fire tv/, "tv"], [/invoice|vehicle|repair/, "van"], [/camera|onvif|stream/, "camera"], [/weather|climate/, "weather"], [/power|energy|coned|electric/, "bolt"], [/deliver|package|order/, "parcel"], [/yard|container|logistic/, "yard"], [/browser/, "tide"], [/voice|sound|decibel|audio/, "speaker"], [/video|film|demo/, "film"], [/lock|security|credit/, "shield"], [/envelope|mail|gmail/, "envelope"], [/chat|text|message/, "chat"], [/trade|ledger|invoice|credit/, "ledger"], [/home assistant|blueprint/, "home"]];
  return hints.find(([re]) => re.test(t))?.[1] ?? "code";
}
export const glyphSvg = (id: string) => (GLYPHS[id] ?? GLYPHS.code!).svg;
