document.addEventListener("submit", e => {
  const f = e.target as HTMLFormElement, b = (e as SubmitEvent).submitter as HTMLButtonElement | null, ask = b?.dataset.ask ?? f.dataset.ask;
  if (ask && !confirm(ask)) return e.preventDefault();
  if (b?.dataset.busy) { b.textContent = b.dataset.busy; b.setAttribute("aria-busy", "true"); }
  setTimeout(() => f.querySelectorAll("button").forEach(x => (x.disabled = true)), 0);
});
addEventListener("pageshow", e => { if ((e as PageTransitionEvent).persisted) location.reload(); });
// Times are typed and shown in the reader's own time zone, and stored in UTC.
document.querySelectorAll<HTMLTimeElement>("time[data-t]").forEach(t => { const d = new Date(t.dateTime); if (!isNaN(+d)) t.textContent = d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); });
document.querySelectorAll<HTMLInputElement>("input[data-local]").forEach(i => {
  const h = document.getElementsByName(i.dataset.local!)[0] as HTMLInputElement;
  if (h.value) { const d = new Date(h.value); i.value = new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }
  i.addEventListener("input", () => { h.value = i.value ? new Date(i.value).toISOString() : ""; });
});
document.querySelectorAll<HTMLElement>("[data-count]").forEach(t => {
  const out = document.getElementById(t.dataset.count!)!, max = Number(t.dataset.max), f = t as HTMLTextAreaElement;
  const see = () => { out.textContent = `${f.value.length} of ${max}`; out.classList.toggle("over", f.value.length > max); }; f.addEventListener("input", see); see();
});
const find = document.querySelector<HTMLInputElement>("[data-find]");
find?.addEventListener("input", () => { const q = find.value.toLowerCase(); document.querySelectorAll<HTMLElement>("[data-row]").forEach(r => (r.hidden = !r.dataset.row!.includes(q))); });
export {};
