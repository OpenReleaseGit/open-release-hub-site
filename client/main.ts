document.querySelectorAll<HTMLButtonElement>("[data-more]").forEach(b => b.addEventListener("click", () => { document.getElementById(b.dataset.more!)?.classList.remove("clip"); b.remove(); }));
// Without WebGL, on a data saver, or with reduced motion, the plain page underneath is the page.
const data = document.getElementById("scene"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches || matchMedia("(prefers-reduced-data:reduce)").matches || (navigator as any).connection?.saveData;
if (data && !calm && document.createElement("canvas").getContext("webgl2")) {
  const html = document.documentElement; html.classList.add("live");
  import(data.dataset.src!).then(m => m.start(document.getElementById("stage"), JSON.parse(data.textContent!))).then(() => html.classList.add("ready")).catch(e => { console.warn("3D off:", e); html.classList.remove("live"); });
}
export {};
