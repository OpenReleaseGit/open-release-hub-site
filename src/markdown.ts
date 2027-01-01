import { marked } from "marked";
import sanitize from "sanitize-html";
import type { Project } from "./projects.ts";
import { slugify } from "./github.ts";

const plain = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const lined = (a: Record<string, string>): Record<string, string> => (/^(center|right)$/i.test(a.align ?? "") ? { align: a.align!.toLowerCase() } : {});
/** GitHub's /blob/ address is a web page about a file. For a picture or an app, people want the file. */
export const fileLink = (u: string, picture = false) => (picture || APP_FILE.test(u) ? u.replace(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/blob\//i, "$1/raw/") : u);
const APP_FILE = /\.(exe|msi|msix|apk|dmg|pkg|deb|rpm|AppImage|zip)(\?[^#]*)?$/i;
/** Takes out what is left empty once the badges are gone. A picture counts as content, however deep it sits in links. */
function hollow(html: string) {
  for (let was = ""; was !== html;) { was = html; html = html.replace(/<(p|a|li|div)\b[^>]*>(?:[\s·\u00a0]|&nbsp;|<br \/>)*<\/\1>/g, ""); }
  return html;
}
/** README and release notes are untrusted: rendered, then stripped to a short list of tags. */
export function renderMarkdown(md: string, p: Project): string {
  const raw = `https://raw.githubusercontent.com/${p.repo}/${p.branch}/`, web = `https://github.com/${p.repo}/blob/${p.branch}/`;
  // Headings get a "doc-" id below, so links inside the README have to ask for the same one.
  const abs = (u: string, base: string) => { if (/^#./.test(u)) return `#doc-${slugify(plain(u.slice(1)))}`; if (/^(https?:|#|mailto:)/i.test(u)) return u; try { return new URL(u.replace(/^\.?\//, ""), base).href; } catch { return "#"; } };
  const html = marked.parse(md, { async: false, gfm: true }) as string;
  const seen = new Map<string, number>();
  const down: Record<string, string> = { h1: "h3", h2: "h3", h3: "h4", h4: "h5", h5: "h6", h6: "h6" };
  const heads = Object.fromEntries(Object.entries(down).map(([from, to]) => [from, (_: string, a: Record<string, string>) => ({ tagName: to, attribs: { ...(a.id ? { id: a.id } : {}), ...lined(a) } } as any)]));
  const clean = sanitize(html, {
    allowedTags: ["h3", "h4", "h5", "h6", "p", "a", "ul", "ol", "li", "strong", "b", "em", "i", "code", "pre", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "img", "br", "hr", "del", "details", "summary", "kbd", "sub", "sup", "div"],
    allowedAttributes: { a: ["href", "rel"], img: ["src", "alt", "loading", "decoding", "width"], h3: ["id", "align"], h4: ["id", "align"], h5: ["id", "align"], h6: ["id", "align"], p: ["align"], div: ["align"], th: ["align"], td: ["align"] },
    allowedSchemes: ["https", "http", "mailto"],
    transformTags: { ...heads, p: (_t, a) => ({ tagName: "p", attribs: lined(a) }), div: (_t, a) => ({ tagName: "div", attribs: lined(a) }),
      a: (_t, a) => ({ tagName: "a", attribs: { href: fileLink(abs(a.href ?? "#", web)), rel: "noopener ugc" } }),
      img: (_t, a) => ({ tagName: "img", attribs: { src: fileLink(abs(a.src ?? "", raw), true).replace(/^http:/, "https:"), alt: a.alt ?? "", loading: "lazy", decoding: "async", ...(a.width && /^\d+%?$/.test(a.width) ? { width: a.width } : {}) } }) },
    exclusiveFilter: f => (f.tag === "img" && /img\.shields\.io|badge/.test(f.attribs.src ?? "")),
  });
  return hollow(clean).replace(/<(h[3-6])((?: align="\w+")?)>([\s\S]*?)<\/\1>/g, (_m, t, at, inner) => { const s = slugify(inner.replace(/<[^>]+>/g, "")), n = seen.get(s) ?? 0; seen.set(s, n + 1); return `<${t} id="doc-${s}${n ? `-${n + 1}` : ""}"${at}>${inner}</${t}>`; })
    .replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, "</table></div>");
}
