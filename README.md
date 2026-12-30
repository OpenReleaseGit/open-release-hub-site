# OpenRelease Hub

The OpenRelease website and the admin suite behind it. One Bun server and one SQLite file.

## See it on your computer

```bash
bun install
bun run demo
```

Open http://127.0.0.1:4310 for the site and http://127.0.0.1:4310/admin for the admin. The first time, use the setup code printed in the terminal to make your account.

The preview fills itself with sample projects and news from `demo/` and sends nothing. The real site never reads that folder: its projects come only from GitHub and your approval, and its news from the feeds you choose.

## Put it online

It needs a server that stays on, because it syncs, posts and answers by itself. GitHub Pages can't run it.

```bash
cp .env.example .env      # set BASE_URL and APP_KEY
docker compose up -d --build
docker compose logs hub   # shows your admin address and setup code
```

Point an HTTPS reverse proxy at port 4310, open the admin address from the log, then:

1. **Settings, GitHub.** Press "Create the token on GitHub". It needs read access to Metadata, Contents and Pull requests, and read and write access to Issues. Private repos only load with a token.
2. **Projects.** Sync, upload images for each project, then approve what visitors may see. A new install shows nothing until you do.
3. **Settings, ChatGPT.** Follow the steps there.
4. **Settings, Social links.** Every one you fill in appears in the footer.
5. **Channels.** Connect accounts. Each starts by suggesting replies and waiting for you.
6. **Search.** Add your Google and Bing codes, then submit `/sitemap.xml`.

Back up the `hub-data` volume and `APP_KEY` together. One is no use without the other.

## Where the admin is

Nothing on the site links to it, and `/admin` answers "not found". The address is made up on first run (something like `/door-3f9a1c…`), kept in the data folder and printed in the log each time the server starts. Set `ADMIN_PATH` to choose your own. The address only hides the door. What locks it is your password, the limit on wrong tries, and a private token on every form.

## How publishing works

A repo reaches the site only when it is public on GitHub **and** approved in the admin. Every page, feed, share image, download and AI reply reads through one rule, `LIVE` in `src/projects.ts`. If a repo goes private or disappears, the next sync withdraws its approval. Forks can't be published.

## Issues and feature requests

**Issues** in the admin lists every issue, feature request and pull request from all your repos, private ones included. Filter by repo, type, priority or stage, sort by votes, change several at once, open one to reply, label, assign or close it, or start a new one.

- Titles, comments, labels and open or closed live on GitHub. Type, priority, stage and private notes live only here.
- Nothing is sent to GitHub unless someone presses a button. ChatGPT can sort, sum up, spot duplicates and draft a reply, but it can't post.
- No public page reads this list.
- It refreshes with each GitHub sync. A webhook with the issues and issue comment events makes it instant.
- The token decides how far the site can reach. Leave Administration off and it can't delete a repo or change its settings. Leave Contents on read and it can't change code.

## ChatGPT

This uses OpenAI's Sign in with ChatGPT flow for open-source apps, so AI work runs on your Plus or Pro plan. Two things to know:

- OpenAI offers it for open-source projects and personal local use. Make this code public with a license before running it on a server, or use an OpenAI API key instead.
- OpenAI only returns to `127.0.0.1`. For a server, Settings gives you a command to run at home and a file to copy over.

## Social platforms

| Platform | Posts | Replies | Watch out for |
| --- | --- | --- | --- |
| Bluesky, Mastodon, Telegram | Yes | Yes | |
| X | Yes | People who mention you | Paid per request, more with a link. X requires written approval for AI replies, so they wait for you until you confirm you have it |
| Threads, Facebook Page, Instagram | Yes | Yes | Needs a Meta app with the listed permissions. Threads tokens last 60 days |
| LinkedIn | Yes | No | Comment access is for approved partners. Tokens last 60 days |
| YouTube | No | Yes | Comments only |
| Discord | Yes | No | One channel per webhook |
| Postiz bridge | Yes | No | For Reddit, TikTok, Pinterest and others Postiz supports |
| Webhook | Yes | No | For n8n, Zapier or your own code |

An automatic reply goes out only when the AI is sure enough, finds no risk, links nowhere but here and your GitHub, and stays under the daily limit. Everything else waits in the inbox. If a platform fails midway, the hub asks you to check instead of risking a double post.

## News

The hub reads RSS and Atom feeds every two hours, picks what matters to people who run their own software, and writes short stories with links to their sources. It works from headlines and summaries only and needs ChatGPT connected. By default every story waits under **News** in the admin until you publish it. You can let it publish by itself, and those stories say so on the page. A story with no source is thrown away.

Only the OpenAI feed was checked when this was built. The others are listed with any error they return, and you can add your own.

## The 3D pages and Blood

| Page | File | What it does |
| --- | --- | --- |
| Home | `client/home.ts` | A universe in the shape of the logo (`universe.ts`): gas marched through a volume, 150,000 orbiting stars and a planet below. Hold it and let go, or scroll, and the film plays. It names no projects |
| Projects | `client/monuments.ts` | Each project's uploaded images as a lit screen over water (`screens.ts`). Until there are some, its symbol in glass |
| News | `client/news.ts` | A light sculpture grown from each story's address, so it's always the same one |
| Lab | `client/lab.ts` | Type a word and four worlds spell it. Share one with `/lab?say=hello` |
| About | `client/about.ts` | The icon comes apart as you read |

They share a stage (`stage.ts`: HDR, bloom, lens and film grain, and it lowers sharpness on slower machines), a lake, glass, a city and a swarm. Without WebGL, on a data saver or with reduced motion, visitors get the same words and links as plain pages.

In the Lab's wall, every tile sits on its own spring. That physics lives in `kernel/`, written twice: in Blood for WebAssembly and in TypeScript. Blood is a pre-alpha language, so the TypeScript one runs unless you build the other:

```bash
bun run build:blood   # needs Blood, Clang and wasm-ld; checks both give the same result
bun run build
```

The server stays on Bun because Blood's own README says its TLS and cryptography aren't ready for production.

## Work on it

```bash
bun run dev
bun test
bun run typecheck
```

Projects without images start as a small drawing in `src/glyphs.ts`. White parts become clear glass and lime parts become lime glass. Add one there and it works as an icon, a share image and a sculpture.
