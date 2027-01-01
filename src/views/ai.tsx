import type { Child } from "hono/jsx";
import { ADMIN } from "../door.ts";
import { all, setting } from "../db.ts";
import { aiReady } from "../chatgpt.ts";
import { ABOUT, DEFAULT_VOICE, JOBS, JOB_IDS, auto, modelName, ownModel, ownVoice, type About, type Auto } from "../jobs.ts";
import { platform } from "../social/platforms.ts";
import { F, Shell, type Ctx } from "./admin.tsx";

const Switch = ({ name, on, title, children }: { name: string; on: boolean; title: string; children?: Child }) => <label class="switch"><span>{title}{children ? <small>{children}</small> : null}</span><input type="checkbox" role="switch" name={name} value="1" checked={on} /></label>;
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export async function AiSettings({ x, models }: { x: Ctx; models: { slug: string; name: string }[] }) {
  const chs = await all("SELECT platform,label,reply_mode,auto_release FROM channels WHERE enabled=1"), mode = setting("news_mode", "draft"), named = (r: typeof chs) => list(r.map(c => `${platform(c.platform).name} (${c.label})`));
  const replying = named(chs.filter(c => platform(c.platform).reply && c.reply_mode === "auto")), posting = named(chs.filter(c => platform(c.platform).post && c.auto_release)), accounts = <a href={`${ADMIN}/channels`}>Accounts</a>;
  const A = ({ k, title, children }: { k: Auto; title: string; children?: Child }) => <Switch name={k} on={auto(k)} title={title}>{children}</Switch>;
  const Pick = ({ name, now, none }: { name: string; now: string; none: string }) => models.length ? <label>Model<select name={name}><option value="">{none}</option>{now && !models.some(m => m.slug === now) ? <option value={now} selected>{now} (not offered right now)</option> : null}{models.map(m => <option value={m.slug} selected={m.slug === now}>{m.name}</option>)}</select></label> : null;
  return <Shell x={x} title="Settings">
    {setting("autopilot", "1") === "1" ? null : <p class="note">Automation is paused, so nothing below runs by itself. Resume it on <a href={ADMIN}>Home</a>.</p>}{aiReady() ? null : <p class="note"><a href={`${ADMIN}/settings#chatgpt`}>Connect ChatGPT</a> to use these. You can set them up now.</p>}
    <F x={x} to={`${ADMIN}/ai`}><h2 style="margin-top:10px">What runs by itself</h2><p class="lede">Switch off anything you’d rather do yourself. What’s off waits for you instead.</p>
      <fieldset class="auto"><legend>Replies to messages</legend>
        <A k="replies_write" title="Suggest a reply to each new message">Off, messages arrive without a suggestion. You can still ask for one in the Inbox.</A>
        <A k="replies_send" title="Send replies without asking">{replying ? `Allowed for ${replying}. ` : "No account allows this yet. "}Choose which do in {accounts}.</A>
        <div class="sub"><b>Send by itself when the message is</b><div class="chips">{(Object.keys(ABOUT) as About[]).map(k => <label><input type="checkbox" name={`reply_${k}`} value="1" checked={auto(`reply_${k}`)} />{ABOUT[k]}</label>)}</div>
          <label>And the AI is at least this sure<select name="min_confidence">{["0.7", "0.8", "0.9", "0.95"].map(v => <option value={v} selected={setting("min_confidence", "0.8") === v}>{Math.round(+v * 100)}%</option>)}</select></label></div></fieldset>
      <fieldset class="auto"><legend>New version posts</legend>
        <A k="releases_write" title="Write a post when a new version comes out">One for each account. Versions that come out while this is off are skipped.</A>
        <A k="releases_send" title="Post it without asking">{posting ? `Allowed for ${posting}, ten minutes after it’s written. ` : "No account allows this yet. "}Choose which do in {accounts}.</A></fieldset>
      <fieldset class="auto"><legend>AI news stories</legend>
        <Switch name="news_write" on={mode !== "off"} title="Look for stories and write them up">Every two hours, from <a href={`${ADMIN}/news`}>your sources</a>.</Switch>
        <Switch name="news_send" on={mode === "auto"} title="Publish them without asking">Marked as automatic on the site. AI can get facts wrong, and drafts let you check them first.</Switch>
        <div class="sub"><label>Most stories in a day<input type="number" name="news_daily" min="1" max="12" value={setting("news_daily", "3")} /></label></div></fieldset>
      <p class="help">GitHub issue replies, project pages, README edits and posts you ask for only happen when you press a button, so they have no switch.</p>
      <h2>How it writes</h2><p class="lede">The general voice covers everything. Open one below to give it a voice{models.length ? " or model" : ""} of its own.</p>
      <label>General voice<textarea name="voice" rows={3} maxlength={1500}>{setting("voice") || DEFAULT_VOICE}</textarea></label><Pick name="model" now={modelName(setting("model"))} none="First available" />
      <div class="jobs">{JOB_IDS.map(j => { const v = ownVoice(j), m = ownModel(j), own = [v && "voice", m && "model"].filter(Boolean).join(" and "); return <details><summary>{JOBS[j].name}<span class="n">{own ? `Own ${own}` : "General"}</span></summary><div><p class="help">{JOBS[j].about}.</p><label class="gap">Voice<small>Used instead of the general voice. Leave blank to use the general one.</small><textarea name={`voice_${j}`} rows={3} maxlength={1500}>{v}</textarea></label><Pick name={`model_${j}`} now={m} none="Same as general" /></div></details>; })}</div>
      {models.length ? null : <p class="help">Models can be chosen here once ChatGPT is connected.</p>}<div class="savebar"><button class="go">Save</button></div></F></Shell>;
}
