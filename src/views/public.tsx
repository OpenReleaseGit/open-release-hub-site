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
interface Page { path: string; title: string; description: string; og?: string; ld?: unknown[]; scene?: { start: string; glyphs: string[] }; children?: Child; noindex?: boolean; nav?: string; feed?: boolean }

function Layout(o: Page) {
  const url = BASE_URL + (o.path === "/" ? "/" : o.path), img = `${BASE_URL}/og/${o.og ?? "home"}.jpg`;
  const scene = o.scene && { start: o.scene.start, kernel: asset("blood.wasm", true), glyphs: Object.fromEntries([...new Set(["symbol", ...o.scene.glyphs])].map(g => [g, GLYPHS[g]?.svg ?? GLYPHS.code!.svg])) };
  return <html lang="en"><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>{o.title}</title><meta name="description" content={o.description} />
    {o.noindex ? <meta name="robots" content="noindex" /> : <><link rel="canonical" href={url} /><meta name="robots" content="max-image-preview:large,max-snippet:-1" /></>}
    <meta name="theme-color" content="#101113" />
    <link rel="icon" href="/icon.svg" type="image/svg+xml" /><link rel="apple-touch-icon" href="/icon-180.png" /><link rel="manifest" href="/site.webmanifest" />
    <link rel="alternate" type="application/atom+xml" title="OpenRelease releases" href="/feed.xml" />
    <link rel="preload" href="/fonts/inter-700Bold.woff2" as="font" type="font/woff2" crossorigin="" />
    <meta property="og:type" content="website" /><meta property="og:site_name" content="OpenRelease" /><meta property="og:title" content={o.title} /><meta property="og:description" content={o.description} /><meta property="og:url" content={url} />
    <meta property="og:image" content={img} /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta name="twitter:card" content="summary_large_image" />
    {setting("google_verify") ? <meta name="google-site-verification" content={setting("google_verify")} /> : null}{setting("bing_verify") ? <meta name="msvalidate.01" content={setting("bing_verify")} /> : null}
    <style>{raw(css)}</style>
    {(o.ld ?? []).length ? ld({ "@context": "https://schema.org", "@graph": o.ld }) : null}
    <script type="speculationrules">{raw(JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: "/*" }, { not: { href_matches: "/admin*" } }, { not: { href_matches: "/get/*" } }] }, eagerness: "moderate" }] }))}</script>
    <script type="module" src={asset("main.js")}></script>
  </head><body>
    <a class="skip" href="#main">Skip to content</a>
    {scene ? <><div class="still">{raw(`<svg viewBox="0 0 100 100" aria-hidden="true">${(GLYPHS[scene.start]?.svg ?? "").replaceAll("#fff", "#34383c")}</svg>`)}</div><canvas id="stage" aria-hidden="true"></canvas><script type="application/json" id="scene" data-src={asset("scene.js")}>{raw(JSON.stringify(scene).replace(/</g, "\\u003c"))}</script></> : null}
    <header class={`top${scene ? "" : " solid"}`}>
      <a class="mark" href="/" aria-label="OpenRelease home"><Mark /></a>
      <nav aria-label="Main"><a href="/projects" aria-current={o.nav === "projects" ? "page" : undefined}>Projects</a><a href="/releases" aria-current={o.nav === "releases" ? "page" : undefined}>Releases</a><a href={GH}>GitHub</a></nav>
    </header>
    <main id="main">{o.children}</main>
    {o.path === "/" ? null : <Foot flat />}
  </body></html>;
}
const Foot = ({ flat }: { flat?: boolean }) => <footer class={`foot${flat ? " flat" : ""}`} data-shape="symbol" data-at="right">
  {flat ? null : <div><h2>Take it apart.</h2><p>Every project links to its source. Read it, change it, or open an issue and tell us what broke. Leave passwords and private details out of screenshots.</p><div class="acts"><a class="btn" href={GH}>See the code on GitHub</a></div></div>}
  <div class="base"><span>OpenRelease</span>{Object.entries(AUDIENCES).map(([k, a]) => <a href={`/for/${k}`}>{a.name}</a>)}<a href="/feed.xml">Release feed</a></div></footer>;

const Rows = ({ list }: { list: Project[] }) => <ul>{list.map(p => { const v = releasesOf(p.id, 1)[0]; return <li><a href={`/projects/${p.slug}`}><Icon id={glyphOf(p)} /><b>{p.title}</b><span>{p.tagline}</span><span class="at">{v ? v.tag : p.pushed_at ? <time datetime={p.pushed_at}>{day(p.pushed_at).replace(/ \d+,/, "")}</time> : ""}</span></a></li>; })}</ul>;
const itemList = (list: Project[]) => ({ "@type": "ItemList", itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${BASE_URL}/projects/${p.slug}`, name: p.title })) });
const crumbs = (...c: [string, string][]) => ({ "@type": "BreadcrumbList", itemListElement: c.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: BASE_URL + path })) });
const MainButton = ({ p }: { p: Project }) => { const d = downloadsFor(p)[0]!;
  return d.kind === "source" && p.content.steps?.length ? <a class="btn" href={`/projects/${p.slug}#install`}>Set it up</a> : <a class="btn" href={`/get/${p.slug}/0`} rel="nofollow">{d.kind === "source" ? "Get the source" : d.platform ? `Download for ${d.platform}` : "Download"}</a>; };

export function Home() {
  const list = live(), top = list.slice(0, 6), find = (n: string) => list.find(p => p.name === n);
  const [a, b, c] = [find("Inkframe-Studio"), find("PrintHarbor"), find("DORINC")];
  return <Layout path="/" title="OpenRelease: open-source apps for creators, home labs and small business" description="Apps that solve real problems: make manga, print by email, watch your cameras on TV, run a repair shop. Download them and read the source."
    scene={{ start: "symbol", glyphs: top.map(glyphOf) }} ld={[ORG, { "@type": "WebSite", "@id": `${BASE_URL}/#site`, url: BASE_URL, name: "OpenRelease", publisher: { "@id": ORG["@id"] } }, itemList(list)]}>
    <section class="hero" data-shape="symbol" data-at="hero"><h1>The open<br />source<br />frontier</h1>
      <div class="row"><p>OpenRelease makes apps for creators, home labs and small businesses. Download one, read the code, and tell us what you’d change.</p>
        <div class="acts"><a class="btn" href="/projects">See the projects</a><a class="plain" href={GH}>GitHub</a></div></div></section>
    <section class="say" data-shape="burst" data-at="center"><p>We build software for problems we run into. {a && b && c ? <>So far that includes <a href={`/projects/${a.slug}`}>making manga</a>, <a href={`/projects/${b.slug}`}>printing by email</a> and <a href={`/projects/${c.slug}`}>running a repair shop</a>.</> : null}</p></section>
    {top.map((p, i) => <section class="show" data-shape={glyphOf(p)} data-at={i % 2 ? "right" : "left"}><div><h2><a href={`/projects/${p.slug}`}>{p.title}</a></h2><p class="tag">{p.tagline}</p>{p.content.summary ? <p class="sum">{p.content.summary}</p> : null}
      <div class="acts"><MainButton p={p} /><a class="plain" href={`/projects/${p.slug}`}>See how it works</a></div></div></section>)}
    {list.length ? <section class="index on-lime"><h2>All {list.length} projects</h2><Rows list={list} /></section> : <section class="index on-lime"><h2>First projects are on their way</h2><p class="filter">Follow along on <a href={GH}>GitHub</a> until they land here.</p></section>}
    <section class="who" aria-label="Browse by audience">{Object.entries(AUDIENCES).filter(([k]) => list.some(p => p.audience === k)).map(([k, x]) => <a href={`/for/${k}`}><strong>{x.name}</strong><span>{x.intro}</span></a>)}</section>
    <Foot />
  </Layout>;
}
export function ProjectsPage({ audience }: { audience?: string }) {
  const everything = live(), a = audience ? AUDIENCES[audience] : undefined, list = a ? everything.filter(p => p.audience === audience) : everything, path = a ? `/for/${audience}` : "/projects";
  return <Layout path={path} nav="projects" noindex={!list.length} title={a ? `${a.h1} | OpenRelease` : "All projects | OpenRelease"} description={a?.description ?? "Every OpenRelease app in one list: desktop tools, Home Assistant add-ons, TV apps and self-hosted software. Download links, guides and source code."}
    ld={[ORG, { "@type": "CollectionPage", url: BASE_URL + path, name: a?.h1 ?? "All projects", mainEntity: itemList(list) }, crumbs(["Home", "/"], [a?.name ?? "Projects", path])]}>
    <div class="page lime index on-lime"><h1>{a?.h1 ?? "Pick one and try it"}</h1><p class="intro">{a?.intro ?? "Each page has the download, what you need to run it, and a link to the source."}</p>
      <nav class="filter" aria-label="Audience"><a href="/projects" aria-current={a ? undefined : "page"}>Everything</a>{Object.entries(AUDIENCES).map(([k, x]) => <a href={`/for/${k}`} aria-current={k === audience ? "page" : undefined}>{x.name}</a>)}</nav><Rows list={list} /></div></Layout>;
}
export function ProjectPage({ p }: { p: Project }) {
  const c = p.content, dl = downloadsFor(p), rel = releasesOf(p.id, 3), v = rel.find(r => !r.prerelease), url = `${BASE_URL}/projects/${p.slug}`, aud = AUDIENCES[p.audience];
  const everything = live().filter(x => x.id !== p.id), others = [...everything.filter(x => x.audience === p.audience), ...everything.filter(x => x.audience !== p.audience)].slice(0, 3);
  const app = { "@type": "SoftwareApplication", "@id": `${url}#app`, name: p.title, description: c.seoDescription ?? p.tagline, url, applicationCategory: c.category ?? "UtilitiesApplication", operatingSystem: c.platforms, softwareVersion: v?.tag, dateModified: p.pushed_at ?? undefined, image: `${BASE_URL}/og/${p.slug}.jpg`, downloadUrl: `${BASE_URL}/get/${p.slug}/0`, license: p.license ? `https://spdx.org/licenses/${p.license}` : undefined, author: { "@id": ORG["@id"] }, featureList: c.features?.map(f => f.title) };
  return <Layout path={`/projects/${p.slug}`} nav="projects" og={p.slug} title={c.seoTitle ?? `${p.title} | OpenRelease`} description={c.seoDescription ?? p.tagline} scene={{ start: glyphOf(p), glyphs: [glyphOf(p)] }}
    ld={[ORG, app, { "@type": "SoftwareSourceCode", name: p.title, codeRepository: `https://github.com/${p.repo}`, programmingLanguage: p.language ?? undefined, targetProduct: { "@id": app["@id"] } }, crumbs(["Home", "/"], ["Projects", "/projects"], [p.title, `/projects/${p.slug}`]), ...(c.faq?.length ? [{ "@type": "FAQPage", mainEntity: c.faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : [])]}>
    <section class="phead" data-shape={glyphOf(p)} data-at="project"><nav class="crumb" aria-label="Breadcrumb"><a href="/projects">Projects</a>{aud ? <> / <a href={`/for/${p.audience}`}>{aud.name}</a></> : null}</nav><h1>{p.title}</h1><p class="tag">{p.tagline}</p><div class="acts"><MainButton p={p} /><a class="plain" href={`https://github.com/${p.repo}`}>Read the source on GitHub</a></div></section>
    <section class="block"><div class="lead"><p>{c.summary ?? p.tagline}</p><dl class="facts">{([["Runs on", c.platforms], ["You need", c.requirements], ["Version", v?.tag], ["Updated", day(p.pushed_at)], ["Written in", p.language], ["License", p.license], ["Stars", p.stars ? String(p.stars) : ""]] as [string, string | undefined | null][]).filter(f => f[1]).map(([k, x]) => <><dt>{k}</dt><dd>{x}</dd></>)}</dl></div></section>
    {c.features?.length ? <section class="block"><h2>What it does</h2><div class="feat">{c.features.map(f => <div><h3>{f.title}</h3><p>{f.text}</p></div>)}</div></section> : null}
    {c.steps?.length ? <section class="block" id="install"><h2>Get it running</h2><ol class="steps">{c.steps.map(s => <li><span>{s}</span></li>)}</ol></section> : null}
    <section class="block" id="download"><h2>Downloads</h2><ul class="files">{dl.map((d, i) => <li><a href={`/get/${p.slug}/${i}`} rel="nofollow">{d.label}<span>{[d.platform, size(d.size)].filter(Boolean).join(", ")}</span></a></li>)}</ul></section>
    {c.faq?.length ? <section class="block"><h2>Questions</h2><div class="qs">{c.faq.map(f => <details class="q"><summary>{f.q}</summary><p>{f.a}</p></details>)}</div></section> : null}
    {rel.length ? <section class="block"><h2>What changed</h2><div class="qs">{rel.map((r, i) => <details class="q" open={i === 0}><summary>{r.title || r.tag}</summary><div class="doc">{raw(renderMarkdown(r.notes || "No notes for this version.", p))}</div></details>)}</div></section> : null}
    {p.readme ? <section class="block"><h2>From the README</h2><div class="doc clip" id="readme">{raw(renderMarkdown(p.readme, p))}</div><div class="acts"><button class="btn quiet" type="button" data-more="readme">Show all of it</button></div></section> : null}
    {others.length ? <section class="block"><h2>More to try</h2><div class="others dark">{others.map(o => <a href={`/projects/${o.slug}`}><Icon id={glyphOf(o)} /><b>{o.title}</b><span>{o.tagline}</span></a>)}</div></section> : null}
  </Layout>;
}
export function latestReleases(n: number) {
  const list = live(), map = new Map(list.map(p => [p.id, p]));
  return all("SELECT * FROM releases ORDER BY published_at DESC LIMIT 400").filter(r => map.has(r.project_id)).slice(0, n).map(r => ({ r, p: map.get(r.project_id)! }));
}
export const ReleasesPage = () => { const items = latestReleases(30); return <Layout path="/releases" nav="releases" noindex={!items.length} title="Latest releases | OpenRelease" description="New versions of every OpenRelease app, newest first, with notes on what changed and links to download." ld={[ORG, crumbs(["Home", "/"], ["Releases", "/releases"])]}>
  <div class="page"><h1>What’s new</h1><p class="intro">{items.length ? <>New versions of every project, newest first. There’s also a <a href="/feed.xml">feed</a>.</> : <>No tagged versions yet. The <a href="/projects">projects page</a> has the current builds.</>}</p><div class="qs">{items.map(({ r, p }) => <article class="rel"><time datetime={r.published_at}>{day(r.published_at)}</time><div><h2><a href={`/projects/${p.slug}`}>{p.title} {r.tag}</a></h2><div class="doc">{raw(renderMarkdown((r.notes || "").slice(0, 3000), p))}</div></div></article>)}</div></div></Layout>; };
export const NotFound = () => <Layout path="/404" noindex title="Page not found | OpenRelease" description="This page isn't here."><div class="page"><h1>Nothing here</h1><p class="intro">The page may have moved, or the project was taken down. Everything we publish is on the <a href="/projects">projects page</a>.</p></div></Layout>;
