import { marked } from "marked";
import sanitize from "sanitize-html";
import type { Project } from "./projects.ts";
import { slugify } from "./github.ts";

/** README and release notes are untrusted: rendered, then stripped to a short list of tags. */
export function renderMarkdown(md: string, p: Project): string {
  const raw = `https://raw.githubusercontent.com/${p.repo}/${p.branch}/`, web = `https://github.com/${p.repo}/blob/${p.branch}/`;
  const abs = (u: string, base: string) => { if (/^(https?:|#|mailto:)/i.test(u)) return u; try { return new URL(u.replace(/^\.?\//, ""), base).href; } catch { return "#"; } };
  const html = marked.parse(md, { async: false, gfm: true }) as string;
  const seen = new Map<string, number>();
  const down: Record<string, string> = { h1: "h3", h2: "h3", h3: "h4", h4: "h5", h5: "h6", h6: "h6" };
  const heads = Object.fromEntries(Object.entries(down).map(([from, to]) => [from, (_: string, a: Record<string, string>) => ({ tagName: to, attribs: a.id ? { id: a.id } : {} } as any)]));
  const clean = sanitize(html, {
    allowedTags: ["h3", "h4", "h5", "h6", "p", "a", "ul", "ol", "li", "strong", "b", "em", "i", "code", "pre", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "img", "br", "hr", "del", "details", "summary", "kbd", "sub", "sup"],
    allowedAttributes: { a: ["href", "rel"], img: ["src", "alt", "loading", "decoding", "width"], h3: ["id"], h4: ["id"], h5: ["id"], h6: ["id"], th: ["align"], td: ["align"] },
    allowedSchemes: ["https", "http", "mailto"],
    transformTags: { ...heads,
      a: (_t, a) => ({ tagName: "a", attribs: { href: abs(a.href ?? "#", web), rel: "noopener ugc" } }),
      img: (_t, a) => ({ tagName: "img", attribs: { src: abs(a.src ?? "", raw).replace(/^http:/, "https:"), alt: a.alt ?? "", loading: "lazy", decoding: "async", ...(a.width && /^\d+%?$/.test(a.width) ? { width: a.width } : {}) } }) },
    exclusiveFilter: f => (f.tag === "img" && /img\.shields\.io|badge/.test(f.attribs.src ?? "")) || (["p", "a", "li"].includes(f.tag) && !f.text.replace(/[\s·\u00a0]/g, "") && !f.mediaChildren?.length),
  });
  return clean.replace(/<(h[3-6])>([\s\S]*?)<\/\1>/g, (_m, t, inner) => { const s = slugify(inner.replace(/<[^>]+>/g, "")), n = seen.get(s) ?? 0; seen.set(s, n + 1); return `<${t} id="doc-${s}${n ? `-${n + 1}` : ""}">${inner}</${t}>`; })
    .replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, "</table></div>");
}
