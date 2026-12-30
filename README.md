# OpenRelease Hub

The OpenRelease website and the admin suite behind it. One Bun server and one SQLite file.

## See it on your computer

```bash
bun install
bun run demo
```

Open http://127.0.0.1:4310. The preview fills itself with sample projects and news from `demo/` and sends nothing. The real site never reads that folder: its projects come only from GitHub and your approval, and its news from the feeds you choose.

## Put it online

It needs a server that stays on, because it syncs, posts and answers by itself. GitHub Pages can't run it.

```bash
cp .env.example .env      # set BASE_URL and APP_KEY
docker compose up -d --build
docker compose logs hub   # shows your setup code
```

Point an HTTPS reverse proxy at port 4310, open `/admin/setup`, then:

1. **Settings, GitHub.** Add a fine-grained token with read access to Contents and Metadata. Private repos only load with a token.
2. **Projects.** Sync, then approve what visitors may see. A new install shows nothing until you do.
3. **Settings, ChatGPT.** Follow the steps there.
4. **Channels.** Connect accounts. Each starts by suggesting replies and waiting for you.
5. **Search.** Add your Google and Bing codes, then submit `/sitemap.xml`.

Back up the `hub-data` volume and `APP_KEY` together. One is no use without the other.

## How publishing works

A repo reaches the site only when it is public on GitHub **and** approved in the admin. Every page, feed, share image, download and AI reply reads through one rule, `LIVE` in `src/projects.ts`. If a repo goes private or disappears, the next sync withdraws its approval. Forks can't be published.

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
| Home | `client/home.ts` | One film scrubbed by scroll, or played by holding the glass and letting go. It names no projects |
| Projects | `client/monuments.ts` | Each project's drawing cast in glass and standing on water |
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

Every project starts as a small drawing in `src/glyphs.ts`. White parts become clear glass and lime parts become lime glass. Add one there and it works as an icon, a share image and a sculpture.
