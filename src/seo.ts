import type { Project } from "./projects.ts";
import { downloadsFor } from "./projects.ts";
export interface Check { ok: boolean; text: string }
/** Things a page can control. Rankings also depend on links, demand and time, which no checklist sees. */
export async function audit(p: Project, others: Project[]): Promise<{ score: number; checks: Check[] }> {
  const c = p.content, t = c.seoTitle ?? "", d = c.seoDescription ?? "", words = [c.summary, ...(c.features ?? []).map(f => f.text), ...(c.faq ?? []).map(f => f.a), ...(c.steps ?? [])].join(" ").split(/\s+/).filter(Boolean).length;
  const checks: Check[] = [
    { ok: t.length >= 25 && t.length <= 60, text: t ? `Search title is ${t.length} characters (aim for 25 to 60)` : "Write a search title" },
    { ok: t.toLowerCase().includes(p.title.toLowerCase()), text: "Search title includes the project name" },
    { ok: d.length >= 110 && d.length <= 160, text: d ? `Search description is ${d.length} characters (aim for 110 to 160)` : "Write a search description" },
    { ok: !others.some(o => o.id !== p.id && o.content.seoTitle && o.content.seoTitle === t), text: "Search title isn't used by another project" },
    { ok: (c.summary?.length ?? 0) >= 120, text: "Summary explains what it does in a few sentences" },
    { ok: (c.features?.length ?? 0) >= 3, text: "List at least three features" },
    { ok: (c.steps?.length ?? 0) >= 2, text: "List the setup steps" },
    { ok: (c.faq?.length ?? 0) >= 2, text: "Answer at least two questions people ask" },
    { ok: words >= 150, text: `${words} words of original text besides the README (aim for 150)` },
    { ok: !!c.platforms, text: "Say what it runs on" },
    { ok: !!p.audience, text: "Choose an audience page" },
    { ok: (await downloadsFor(p)).some(x => x.kind === "app") || /docker|add-on|hacs/i.test(c.platforms ?? ""), text: "Has a ready-made download, or runs from Docker or Home Assistant" },
    { ok: !!p.license, text: p.license ? `Licensed under ${p.license}` : "Add a license file on GitHub. Without one, people can read the code but have no right to reuse it" },
  ];
  return { score: Math.round(checks.filter(x => x.ok).length / checks.length * 100), checks };
}
