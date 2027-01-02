document.addEventListener("submit", e => {
  const f = e.target as HTMLFormElement, b = (e as SubmitEvent).submitter as HTMLButtonElement | null, ask = b?.dataset.ask ?? f.dataset.ask;
  if (ask && !confirm(ask)) return e.preventDefault();
  if (b?.dataset.busy) { b.textContent = b.dataset.busy; b.setAttribute("aria-busy", "true"); }
  setTimeout(() => f.querySelectorAll("button").forEach(x => (x.disabled = true)), 0);
});
addEventListener("pageshow", e => { if ((e as PageTransitionEvent).persisted) location.reload(); });
// Times are typed and shown in the reader's own time zone, and stored in UTC.
document.querySelectorAll<HTMLTimeElement>("time[data-t]").forEach(t => { const d = new Date(t.dateTime); if (!isNaN(+d)) t.textContent = d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); });
document.querySelectorAll<HTMLTimeElement>("time[data-ago]").forEach(t => { const d = new Date(t.dateTime); if (!isNaN(+d)) t.title = d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); });
document.querySelectorAll<HTMLInputElement>("input[data-local]").forEach(i => {
  const h = document.getElementsByName(i.dataset.local!)[0] as HTMLInputElement;
  if (h.value) { const d = new Date(h.value); i.value = new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }
  i.addEventListener("input", () => { h.value = i.value ? new Date(i.value).toISOString() : ""; });
});
document.querySelectorAll<HTMLElement>("[data-count]").forEach(t => {
  const out = document.getElementById(t.dataset.count!)!, max = Number(t.dataset.max), f = t as HTMLTextAreaElement;
  const see = () => { out.textContent = `${f.value.length} of ${max}`; out.classList.toggle("over", f.value.length > max); }; f.addEventListener("input", see); see();
});
// Pasting the address from a ChatGPT sign-in finishes it, with no second click.
document.querySelector<HTMLInputElement>("[data-paste]")?.addEventListener("paste", e => { const i = e.currentTarget as HTMLInputElement; setTimeout(() => { if (/[?&]state=/.test(i.value) && /[?&](code|error)=/.test(i.value)) i.form!.requestSubmit(i.form!.querySelector("button")); }, 0); });
document.documentElement.classList.add("js");
document.querySelectorAll<HTMLFormElement>("form[data-auto]").forEach(f => f.addEventListener("change", () => f.requestSubmit()));
const boxes = [...document.querySelectorAll<HTMLInputElement>(".issues input[name=id]")], every = document.querySelector<HTMLInputElement>("[data-all]"), bulk = document.querySelector<HTMLButtonElement>("[data-bulk]"), what = document.querySelector<HTMLSelectElement>("select[name=what]");
if (every && bulk && what) {
  const bar = bulk.closest<HTMLElement>(".bulk")!;
  const see = () => { const n = boxes.filter(b => b.checked).length; every.checked = n === boxes.length; every.indeterminate = n > 0 && n < boxes.length; bulk.disabled = !n || !what.value; document.querySelector("[data-picked]")!.textContent = `${n} selected`; bar.classList.toggle("on", n > 0); if (what.value.startsWith("close:")) bulk.dataset.ask = `Close ${n} on GitHub?`; else delete bulk.dataset.ask; };
  every.addEventListener("change", () => { boxes.forEach(b => (b.checked = every.checked)); see(); }); boxes.forEach(b => b.addEventListener("change", see)); what.addEventListener("change", see); see();
}
document.querySelector<HTMLButtonElement>("[data-more]")?.addEventListener("click", e => { const t = (e.currentTarget as HTMLElement).closest("table")!; t.classList.add("all"); t.tFoot!.remove(); });
const find = document.querySelector<HTMLInputElement>("[data-find]");
find?.addEventListener("input", () => { const q = find.value.toLowerCase(); document.querySelectorAll<HTMLElement>("[data-row]").forEach(r => (r.hidden = !r.dataset.row!.includes(q))); });
// Artwork is shrunk to a sensible size here before it's sent. That also drops camera details such as where a photo was taken.
document.querySelectorAll<HTMLFormElement>("form.drop").forEach(f => {
  const box = f.querySelector<HTMLInputElement>("input[type=file]")!, go = f.querySelector("button")!;
  async function shrink(x: File) { try { const b = await createImageBitmap(x), k = Math.min(1, 2200 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext("2d")!; g.fillStyle = "#050708"; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); const out = await new Promise<Blob | null>(r => c.toBlob(r, "image/jpeg", .9)); return out?.type === "image/jpeg" ? new File([out], x.name.replace(/\.\w+$/, ".jpg"), { type: out.type }) : x; } catch { return x; } }
  async function take(list: Iterable<File>) { go.disabled = true; const t = new DataTransfer(); for (const x of list) t.items.add(await shrink(x)); box.files = t.files; go.disabled = false; }
  box.addEventListener("change", () => take([...box.files!])); f.addEventListener("dragover", e => { e.preventDefault(); f.classList.add("over"); }); f.addEventListener("dragleave", () => f.classList.remove("over"));
  f.addEventListener("drop", e => { e.preventDefault(); f.classList.remove("over"); take([...e.dataTransfer!.files].filter(x => x.type.startsWith("image/"))); });
});
document.querySelector<HTMLButtonElement>("[data-copy]")?.addEventListener("click", async e => { const b = e.currentTarget as HTMLButtonElement, i = b.parentElement!.querySelector<HTMLInputElement>("[data-copy-from]")!; i.select(); try { await navigator.clipboard.writeText(i.value); } catch { document.execCommand("copy"); } b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); });
// A video goes up in pieces. When the connection drops, it asks how far YouTube got and carries on from there.
document.querySelector<HTMLFormElement>("form[data-upload]")?.addEventListener("submit", async e => {
  e.preventDefault(); e.stopPropagation();
  const f = e.currentTarget as HTMLFormElement, to = f.dataset.upload!, go = f.querySelector("button")!, bar = f.querySelector("progress")!, box = f.querySelector<HTMLElement>("[data-progress]")!, say = box.querySelector("p")!, bad = f.querySelector<HTMLElement>("[role=alert]")!, data = new FormData(f), file = data.get("file") as File, csrf = String(data.get("_csrf"));
  const send = async (url: string, d: FormData): Promise<any> => { let r: Response; try { r = await fetch(url, { method: "POST", body: d }); } catch { throw { again: true, message: "The connection dropped." }; } const j = await r.json().catch(() => null); if (!r.ok || !j) throw { again: r.status >= 500 || j?.again, message: j?.err ?? (r.status === 403 ? "You were signed out. Reload the page." : "The upload stopped.") }; return j; };
  const leave = (x: BeforeUnloadEvent) => x.preventDefault();
  data.delete("file"); data.set("size", String(file.size)); data.set("type", file.type); go.disabled = true; bad.hidden = true; box.hidden = false; bar.value = 0; say.textContent = "Starting…"; addEventListener("beforeunload", leave);
  try {
    const { key, piece } = await send(to, data);
    for (let at = 0, misses = 0, ask = false; ; ) {
      const d = new FormData(); d.set("_csrf", csrf); d.set("key", key); d.set("from", String(at)); if (!ask && at < file.size) d.set("piece", file.slice(at, at + piece), "piece");
      try { const r = await send(`${to}/piece`, d); if (r.video) { say.textContent = "Done."; bar.value = 1; removeEventListener("beforeunload", leave); location.href = f.dataset.done + r.video; return; } ask = false; if (r.next > at) misses = 0; else if (++misses > 6) throw { message: "YouTube stopped taking the video. Try again." }; at = r.next; bar.value = at / file.size; say.textContent = `${Math.floor((at / file.size) * 100)}% uploaded`; }
      catch (x: any) { if (!x.again || ++misses > 6) throw x; ask = true; say.textContent = "The connection dropped. Trying again…"; await new Promise(r => setTimeout(r, 1000 * 2 ** misses)); }
    }
  } catch (x: any) { bad.textContent = x.message ?? "The upload stopped."; bad.hidden = false; box.hidden = true; go.disabled = false; removeEventListener("beforeunload", leave); }
});
export {};
