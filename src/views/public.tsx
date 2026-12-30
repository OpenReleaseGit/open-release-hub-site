import type { Child } from "hono/jsx";
import { raw } from "hono/html";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE_URL, GITHUB_OWNER, ROOT } from "../config.ts";
import { asset } from "../assets.ts";
import { AUDIENCES, downloadsFor, live, releasesOf, type Project } from "../projects.ts";
import { GLYPHS, SYMBOL_ARROW, SYMBOL_RING, glyphSvg, guessGlyph } from "../glyphs.ts";
import { renderMarkdown } from "../markdown.ts";
import { all, setting } from "../db.ts";

const css = readFileSync(join(ROOT, "client/site.css"), "utf8").replace(/\n\s*/g, "");
const GH = `https://github.com/${GITHUB_OWNER}`;
const day = (s?: string | null) => (s ? new Date(s).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
export const size = (n?: number) => (!n ? "" : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export const glyphOf = (p: Project) => p.glyph || guessGlyph(`${p.name} ${p.description} ${p.tagline} ${p.topics.join(" ")}`);
export const Mark = ({ big }: { big?: boolean }) => <svg class={big ? "m" : undefined} viewBox="0 0 100 100" aria-hidden="true" fill="#D2FF15"><path d={SYMBOL_RING} /><path d={SYMBOL_ARROW} /></svg>;
export const Icon = ({ id }: { id: string }) => <svg class="ico" viewBox="0 0 100 100" aria-hidden="true">{raw(glyphSvg(id).replaceAll('"#D2FF15"', '"var(--g)"').replaceAll('"#fff"', '"var(--w)"'))}</svg>;
const ld = (o: unknown) => <script type="application/ld+json">{raw(JSON.stringify(o).replace(/</g, "\\u003c"))}</script>;

const ORG = { "@type": "Organization", "@id": `${BASE_URL}/#org`, name: "OpenRelease", url: BASE_URL, logo: `${BASE_URL}/icon-512.png`, sameAs: [GH] };
interface Page { path: string; title: string; description: string; og?: string; ld?: unknown[]; body?: string; scene?: { file: "home.js" | "gallery.js"; data: Record<string, unknown> }; children?: Child; noindex?: boolean; nav?: string; foot?: boolean }
const art = (id: string) => (GLYPHS[id] ?? GLYPHS.code!).svg;
const json = (o: unknown) => raw(JSON.stringify(o).replace(/</g, "\\u003c"));

function Layout(o: Page) {
  const url = BASE_URL + (o.path === "/" ? "/" : o.path), img = `${BASE_URL}/og/${o.og ?? "home"}.jpg`;
  return <html lang="en" class={o.body === "wallpage" ? "wallpage" : undefined}><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>{o.title}</title><meta name="description" content={o.description} />
    {o.noindex ? <meta name="robots" content="noindex" /> : <><link rel="canonical" href={url} /><meta name="robots" content="max-image-preview:large,max-snippet:-1" /></>}
    <meta name="theme-color" content={o.path === "/" ? "#D2FF15" : "#eeefe9"} />
    <link rel="icon" href="/icon.svg" type="image/svg+xml" /><link rel="apple-touch-icon" href="/icon-180.png" /><link rel="manifest" href="/site.webmanifest" />
    <link rel="alternate" type="application/atom+xml" title="OpenRelease releases" href="/feed.xml" />
    <link rel="preload" href="/fonts/inter-700Bold.woff2" as="font" type="font/woff2" crossorigin="" />
    {o.scene ? <link rel="modulepreload" href={asset(o.scene.file)} /> : null}
    <meta property="og:type" content="website" /><meta property="og:site_name" content="OpenRelease" /><meta property="og:title" content={o.title} /><meta property="og:description" content={o.description} /><meta property="og:url" content={url} />
    <meta property="og:image" content={img} /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta name="twitter:card" content="summary_large_image" />
    {setting("google_verify") ? <meta name="google-site-verification" content={setting("google_verify")} /> : null}{setting("bing_verify") ? <meta name="msvalidate.01" content={setting("bing_verify")} /> : null}
    <style>{raw(css)}</style>
    {(o.ld ?? []).length ? ld({ "@context": "https://schema.org", "@graph": o.ld }) : null}
    <script type="speculationrules">{raw(JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: "/*" }, { not: { href_matches: "/admin*" } }, { not: { href_matches: "/get/*" } }] }, eagerness: "moderate" }] }))}</script>
    <script type="module" src={asset("main.js")}></script>
  </head><body class={o.body}>
    <a class="skip" href="#main">Skip to content</a>
    {o.scene ? <><canvas id="stage" aria-hidden="true"></canvas><script type="application/json" id="scene" data-src={asset(o.scene.file)}>{json({ ...o.scene.data, kernel: asset("blood.wasm", true) })}</script></> : null}
    <header class="top"><a class="mark" href="/" aria-label="OpenRelease home"><svg viewBox="0 0 100 100" aria-hidden="true"><path d={SYMBOL_RING} /><path d={SYMBOL_ARROW} /></svg></a>
      <nav aria-label="Main"><a href="/projects" aria-current={o.nav === "projects" ? "page" : undefined}>Projects</a><a href="/releases" aria-current={o.nav === "releases" ? "page" : undefined}>Releases</a><a href={GH}>GitHub</a></nav></header>
    <main id="main">{o.children}</main>
    {o.foot === false ? null : <footer class="foot"><Links /></footer>}
  </body></html>;
}
const Links = () => <div class="base"><span>OpenRelease</span>{live().length ? Object.entries(AUDIENCES).filter(([k]) => live().some(p => p.audience === k)).map(([k, a]) => <a href={`/for/${k}`}>{a.name}</a>) : null}<a href="/releases">Releases</a><a href={GH}>GitHub</a></div>;
const itemList = (list: Project[]) => ({ "@type": "ItemList", itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${BASE_URL}/projects/${p.slug}`, name: p.title })) });
const crumbs = (...c: [string, string][]) => ({ "@type": "BreadcrumbList", itemListElement: c.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: BASE_URL + path })) });
const MainButton = ({ p }: { p: Project }) => { const d = downloadsFor(p)[0]!;
  return d.kind === "source" && p.content.steps?.length ? <a class="btn" href={`/projects/${p.slug}#install`}>Set it up</a> : <a class="btn" href={`/get/${p.slug}/0`} rel="nofollow">{d.kind === "source" ? "Get the source" : d.platform ? `Download for ${d.platform}` : "Download"}</a>; };
const Flat = ({ id }: { id: string }) => <svg class="flat" viewBox="0 0 100 100" aria-hidden="true">{raw(art(id).replaceAll("#fff", "#101113"))}</svg>;

/** The home page is the icon and nothing else. It names no projects, so it never needs editing when they change. */
export function Home() {
  const mark = (c?: string) => <svg class={c} viewBox="0 0 100 100" aria-hidden="true" fill="#101113"><path d={SYMBOL_RING} /><path d={SYMBOL_ARROW} /></svg>;
  return <Layout path="/" body="home" foot={false} title="OpenRelease: apps you can download and take apart" description="OpenRelease builds apps for creators, home labs and small businesses, then lets them go. Download one, read the source and make it yours."
    scene={{ file: "home.js", data: { ring: `<path d="${SYMBOL_RING}"/><path d="${SYMBOL_ARROW}" fill="#D2FF15"/>` } }} ld={[ORG, { "@type": "WebSite", "@id": `${BASE_URL}/#site`, url: BASE_URL, name: "OpenRelease", publisher: { "@id": ORG["@id"] } }]}>
    <div class="trip"><section class="poster"><h1 class="sr">OpenRelease</h1>{mark()}</section><section class="poster b2"><p>We build apps</p></section><section class="poster b3"><p>then we let them go</p></section>
      <section class="poster end">{mark("big")}<a class="take" href="/projects">Take one</a><Links /></section></div>
    <button id="hold" type="button">Hold, then let go</button><svg id="dial" viewBox="0 0 56 56" aria-hidden="true"><g><circle cx="28" cy="28" r="24" /><circle cx="28" cy="28" r="24" /></g></svg>
  </Layout>;
}
export function ProjectsPage({ audience }: { audience?: string }) {
  const everything = live(), a = audience ? AUDIENCES[audience] : undefined, list = a ? everything.filter(p => p.audience === audience) : everything, path = a ? `/for/${audience}` : "/projects", ids = [...new Set(["symbol", ...list.map(glyphOf)])];
  return <Layout path={path} body="wallpage" nav="projects" noindex={!list.length} title={a ? `${a.h1} | OpenRelease` : "All projects | OpenRelease"} description={a?.description ?? "Every OpenRelease app, one screen each: desktop tools, Home Assistant add-ons, TV apps and self-hosted software. Download links, guides and source code."}
    scene={{ file: "gallery.js", data: { glyphs: Object.fromEntries(ids.map(g => [g, art(g)])) } }} ld={[ORG, { "@type": "CollectionPage", url: BASE_URL + path, name: a?.h1 ?? "All projects", mainEntity: itemList(list) }, crumbs(["Home", "/"], [a?.name ?? "Projects", path])]}>
    <h1 class="sr">{a?.h1 ?? "All projects"}</h1>
    {list.length ? list.map(p => <section class="stop" data-glyph={glyphOf(p)}><Flat id={glyphOf(p)} /><a class="slab" href={`/projects/${p.slug}`}><strong style={`--n:${p.title.length}`}>{p.title}</strong><span>{p.tagline}</span></a></section>)
      : <section class="stop" data-glyph="symbol"><Flat id="symbol" /><a class="slab" href={GH}><strong style="--n:15">Nothing out yet</strong><span>The first ones will land here. Until then, watch the work on GitHub.</span></a></section>}
    {list.length > 1 || a ? <section class="run"><nav class="filter" aria-label="Audience"><a href="/projects" aria-current={a ? undefined : "page"}>Everything</a>{Object.entries(AUDIENCES).filter(([k]) => everything.some(p => p.audience === k)).map(([k, x]) => <a href={`/for/${k}`} aria-current={k === audience ? "page" : undefined}>{x.name}</a>)}</nav>
      <p>{list.map((p, i) => <><a href={`/projects/${p.slug}`}>{p.title}</a>{i < list.length - 1 ? <span class="faint">, </span> : null}</>)}</p></section> : null}
  </Layout>;
}
export function ProjectPage({ p }: { p: Project }) {
  const c = p.content, dl = downloadsFor(p), rel = releasesOf(p.id, 3), v = rel.find(r => !r.prerelease), url = `${BASE_URL}/projects/${p.slug}`, g = glyphOf(p);
  const everything = live(), at = everything.findIndex(x => x.id === p.id), next = everything.length > 1 ? everything[(at + 1) % everything.length]! : undefined, aud = AUDIENCES[p.audience];
  const app = { "@type": "SoftwareApplication", "@id": `${url}#app`, name: p.title, description: c.seoDescription ?? p.tagline, url, applicationCategory: c.category ?? "UtilitiesApplication", operatingSystem: c.platforms, softwareVersion: v?.tag, dateModified: p.pushed_at ?? undefined, image: `${BASE_URL}/og/${p.slug}.jpg`, downloadUrl: `${BASE_URL}/get/${p.slug}/0`, license: p.license ? `https://spdx.org/licenses/${p.license}` : undefined, author: { "@id": ORG["@id"] }, featureList: c.features?.map(f => f.title) };
  return <Layout path={`/projects/${p.slug}`} nav="projects" og={p.slug} title={c.seoTitle ?? `${p.title} | OpenRelease`} description={c.seoDescription ?? p.tagline} scene={{ file: "gallery.js", data: { glyphs: Object.fromEntries([g, ...(next ? [glyphOf(next)] : [])].map(x => [x, art(x)])) } }}
    ld={[ORG, app, { "@type": "SoftwareSourceCode", name: p.title, codeRepository: `https://github.com/${p.repo}`, programmingLanguage: p.language ?? undefined, targetProduct: { "@id": app["@id"] } }, crumbs(["Home", "/"], ["Projects", "/projects"], [p.title, `/projects/${p.slug}`]), ...(c.faq?.length ? [{ "@type": "FAQPage", mainEntity: c.faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : [])]}>
    <section class="stop" data-glyph={g}><Flat id={g} /><div class="slab"><h1 style={`--n:${p.title.length}`}>{p.title}</h1><span>{p.tagline}</span><div class="acts"><MainButton p={p} /><a class="plain" href={`https://github.com/${p.repo}`}>Read the source on GitHub</a></div></div></section>
    <section class="sheet"><p class="big">{c.summary ?? p.tagline}</p>
      <dl class="facts">{([["Runs on", c.platforms], ["You need", c.requirements], ["Version", v?.tag], ["Updated", day(p.pushed_at)], ["Written in", p.language], ["License", p.license], ["Stars", p.stars ? String(p.stars) : ""]] as [string, string | undefined | null][]).filter(f => f[1]).map(([k, x]) => <div><dt>{k}</dt><dd>{x}</dd></div>)}{aud ? <div><dt>Made for</dt><dd><a href={`/for/${p.audience}`}>{aud.name}</a></dd></div> : null}</dl>
      {c.features?.length ? <div class="does">{c.features.map(f => <div><h3>{f.title}</h3><p>{f.text}</p></div>)}</div> : null}</section>
    <section class="go" id="install"><h2>Get it running</h2>{c.steps?.length ? <ol class="steps">{c.steps.map(s => <li><span>{s}</span></li>)}</ol> : null}
      <ul class="files" id="download">{dl.map((d, i) => <li><a href={`/get/${p.slug}/${i}`} rel="nofollow">{d.label}</a><span>{[d.platform, size(d.size)].filter(Boolean).join(", ")}</span></li>)}</ul></section>
    {c.faq?.length || rel.length || p.readme ? <section class="sheet">
      {c.faq?.length ? <><h2>Questions</h2>{c.faq.map(f => <details class="q"><summary>{f.q}</summary><p>{f.a}</p></details>)}</> : null}
      {rel.length ? <div class="gap"><h2>What changed</h2>{rel.map((r, i) => <details class="q" open={i === 0}><summary>{r.title || r.tag}</summary><div class="doc">{raw(renderMarkdown(r.notes || "No notes for this version.", p))}</div></details>)}</div> : null}
      {p.readme ? <div class="gap"><h2>The README</h2><div class="doc clip" id="readme">{raw(renderMarkdown(p.readme, p))}</div><div class="acts"><button class="btn" type="button" data-more="readme">Show all of it</button></div></div> : null}</section> : null}
    {next ? <section class="stop" data-glyph={glyphOf(next)}><Flat id={glyphOf(next)} /><a class="slab" href={`/projects/${next.slug}`}><strong style={`--n:${next.title.length}`}>{next.title}</strong><span>{next.tagline}</span></a></section> : null}
  </Layout>;
}
export function latestReleases(n: number) {
  const list = live(), map = new Map(list.map(p => [p.id, p]));
  return all("SELECT * FROM releases ORDER BY published_at DESC LIMIT 400").filter(r => map.has(r.project_id)).slice(0, n).map(r => ({ r, p: map.get(r.project_id)! }));
}
export const ReleasesPage = () => { const items = latestReleases(30); return <Layout path="/releases" nav="releases" noindex={!items.length} title="Latest releases | OpenRelease" description="New versions of every OpenRelease app, newest first, with notes on what changed and links to download." ld={[ORG, crumbs(["Home", "/"], ["Releases", "/releases"])]}>
  <div class="page"><h1>What’s new</h1><p class="intro">{items.length ? <>New versions of every project, newest first. There’s also a <a href="/feed.xml">feed</a>.</> : <>No tagged versions yet. The <a href="/projects">projects page</a> has the current builds.</>}</p><div class="gap">{items.map(({ r, p }) => <article class="rel"><div><h2><a href={`/projects/${p.slug}`}>{p.title} {r.tag}</a></h2><time datetime={r.published_at}>{day(r.published_at)}</time></div><div><div class="doc">{raw(renderMarkdown((r.notes || "").slice(0, 3000), p))}</div></div></article>)}</div></div></Layout>; };
export const NotFound = () => <Layout path="/404" noindex title="Page not found | OpenRelease" description="This page isn't here."><div class="page"><h1>Nothing here</h1><p class="intro">The page may have moved, or the project was taken down. Everything we publish is on the <a href="/projects">projects page</a>.</p></div></Layout>;
