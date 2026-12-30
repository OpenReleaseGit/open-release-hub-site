const top = document.querySelector<HTMLElement>(".top");
document.querySelectorAll<HTMLButtonElement>("[data-more]").forEach(b => b.addEventListener("click", () => { document.getElementById(b.dataset.more!)?.classList.remove("clip"); b.remove(); }));
// The bar turns solid as soon as text can scroll underneath it.
if (top && !top.classList.contains("solid")) {
  const see = () => top.classList.toggle("solid", scrollY > 24);
  addEventListener("scroll", see, { passive: true }); see();
}
const data = document.getElementById("scene");
const slow = (navigator as any).connection?.saveData || matchMedia("(prefers-reduced-data:reduce)").matches;
if (data && !slow) {
  const go = async () => {
    const canvas = document.getElementById("stage") as HTMLCanvasElement;
    try {
      if (!document.createElement("canvas").getContext("webgl2")) return;
      const { start } = await import(data.dataset.src!);
      await start(canvas, JSON.parse(data.textContent!));
      canvas.classList.add("on"); document.body.classList.add("has-stage");
    } catch (e) { console.warn("3D scene off:", e); }
  };
  const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 800 }) : setTimeout(go, 60));
  document.readyState === "complete" ? idle() : addEventListener("load", idle);
}
export {};
