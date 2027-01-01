document.querySelectorAll<HTMLButtonElement>("[data-more]").forEach(b => b.addEventListener("click", () => { document.getElementById(b.dataset.more!)?.classList.remove("clip"); b.remove(); }));
// A link to a heading further down the folded README opens it first.
const unfold = (hash: string) => { const at = /^#doc-./.test(hash) && document.getElementById(hash.slice(1)), box = at && at.closest(".clip"); if (!box) return; document.querySelector(`[data-more="${box.id}"]`)?.remove(); box.classList.remove("clip"); at.scrollIntoView(); };
document.addEventListener("click", e => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#doc-"]'); if (a) unfold(a.hash); }); unfold(location.hash);
// Without WebGL, on a data saver, or with reduced motion, the plain page underneath is the page.
const data = document.getElementById("scene"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches || matchMedia("(prefers-reduced-data:reduce)").matches || (navigator as any).connection?.saveData;
if (data && !calm && document.createElement("canvas").getContext("webgl2")) {
  const html = document.documentElement; html.classList.add("live");
  import(data.dataset.src!).then(m => m.start(document.getElementById("stage"), JSON.parse(data.textContent!))).then(() => html.classList.add("ready")).catch(e => { console.warn("3D off:", e); html.classList.remove("live"); });
}
const menu = document.querySelector<HTMLDialogElement>("dialog.menu"); document.querySelector(".burger")?.addEventListener("click", () => menu?.showModal()); menu?.querySelector("button")?.addEventListener("click", () => menu.close()); menu?.addEventListener("click", e => { if ((e.target as Element).closest("a")) menu.close(); });
export {};
