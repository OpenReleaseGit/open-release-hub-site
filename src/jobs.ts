import { all, run, setting, setSetting, type Row } from "./db.ts";

/* Everything ChatGPT writes here. Each one has its own voice and model, and falls back to the general ones. */
export const JOBS = {
  replies: { name: "Replies to messages", about: "Answers to mentions and comments on your social accounts" },
  releases: { name: "New version posts", about: "Posts that announce a new release" },
  posts: { name: "Posts you ask for", about: "“Write with ChatGPT” under Social, Posts" },
  news: { name: "AI news stories", about: "Stories written from your news sources" },
  issues: { name: "GitHub issue replies", about: "Summaries and suggested replies on the Issues page" },
  pages: { name: "Project pages", about: "Page text drafted from a repo’s README" },
  readme: { name: "README edits", about: "“Rewrite with ChatGPT” in the README designer" },
} as const;
export type Job = keyof typeof JOBS;
export const JOB_IDS = Object.keys(JOBS) as Job[];

export const DEFAULT_VOICE = "Plain and direct, like a maker explaining their own app to a friend. Say what someone can do with it. Short sentences. No hype words, no emoji, no hashtags, no exclamation marks.";
export const ownVoice = (j: Job) => setting(`voice_${j}`), ownModel = (j: Job) => modelName(setting(`model_${j}`));
export const voiceFor = (j: Job) => ownVoice(j) || setting("voice") || DEFAULT_VOICE;
/** Browsers have filled the model box with an email address, so anything that can't be a model name counts as unset. */
export const modelName = (v: string) => (/^[\w.:\/-]{1,100}$/.test(v) ? v : "");

/* ---------- What runs without being asked ---------- */
/** What a message can be about. Each can be answered automatically or always left for a person. */
export const ABOUT = { question: "Questions", praise: "Thanks and praise", bug: "Bug reports", feature: "Feature requests", other: "Anything else" } as const;
export type About = keyof typeof ABOUT;
export const aboutOf = (intent: string): About => (/bug|problem|error/i.test(intent) ? "bug" : /feature|request/i.test(intent) ? "feature" : /question/i.test(intent) ? "question" : /praise|thank/i.test(intent) ? "praise" : "other");
/** On until switched off here. Sending also needs the account's own permission, under Social, Accounts. */
export const AUTO = ["replies_write", "replies_send", "releases_write", "releases_send", ...(Object.keys(ABOUT) as About[]).map(k => `reply_${k}` as const)] as const;
export type Auto = (typeof AUTO)[number];
export const auto = (k: Auto) => setting(`auto_${k}`, "1") === "1";

const SURE = ["0.7", "0.8", "0.9", "0.95"];
export async function saveJobs(f: Record<string, unknown>) {
  const text = (k: string) => (typeof f[k] === "string" ? (f[k] as string).trim() : ""), ticked = (k: string) => text(k) === "1";
  for (const k of AUTO) await setSetting(`auto_${k}`, ticked(k) ? "1" : "0");
  if (!auto("releases_send")) await holdReleasePosts();
  await setSetting("news_mode", !ticked("news_write") ? "off" : ticked("news_send") ? "auto" : "draft");
  await setSetting("news_daily", String(Math.max(1, Math.min(12, Math.round(Number(text("news_daily"))) || 3))));
  if (SURE.includes(text("min_confidence"))) await setSetting("min_confidence", text("min_confidence"));
  for (const k of ["voice", ...JOB_IDS.map(j => `voice_${j}`)]) await setSetting(k, text(k).slice(0, 1500));
  // The model lists only show while ChatGPT is connected. Without them, what was chosen before stays.
  for (const k of ["model", ...JOB_IDS.map(j => `model_${j}`)]) if (k in f) await setSetting(k, modelName(text(k)));
}
/** Posts queued by themselves wait ten minutes before they go out. Switching that off catches them; ones a person scheduled stay. */
async function holdReleasePosts() {
  for (const p of await all<Row>("SELECT id,due_at,created_at FROM posts WHERE source='release' AND status='scheduled' AND due_at IS NOT NULL"))
    if (Math.abs(Date.parse(p.due_at) - Date.parse(p.created_at) - RELEASE_WAIT) < 5000) await run("UPDATE posts SET status='draft', due_at=NULL WHERE id=? AND status='scheduled'", p.id);
}
export const RELEASE_WAIT = 10 * 60_000;
