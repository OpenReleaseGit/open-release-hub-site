# OpenRelease Hub

The OpenRelease website and the admin suite behind it. One Bun server and a Postgres database.

## See it on your computer

```bash
git clone https://github.com/OpenReleaseGit/open-release-hub-site.git
cd open-release-hub-site
bun install
bun run demo
```

Open http://127.0.0.1:4310 for the site and http://127.0.0.1:4310/admin for the admin. The first time, use the setup code printed in the terminal to make your account.

The preview fills itself with sample projects and news from `demo/` and sends nothing. It uses a SQLite file, so there's no database to install. The real site never reads that folder: its projects come only from GitHub and your approval, and its news from the feeds you choose.

## Put it online with Dokploy

1. In a Dokploy project, create a **Postgres** database and deploy it. Copy its **Internal Connection URL**. An outside Postgres works too: use its address, with `?sslmode=require` at the end if it asks for TLS.
2. Add a **Compose** service with `OpenReleaseGit/open-release-hub-site` and the `main` branch. Keep the compose path Dokploy fills in, `./docker-compose.yml`.
3. Under **Environment**, add two lines:

   ```
   BASE_URL=https://your-domain.com
   DATABASE_URL=postgresql://user:password@host:5432/name
   ```
4. Point the domain at your server with a DNS A record. Then, under **Domains** (newer versions: **Settings, Networking, Domains**), add it for the service `hub` on port `4310`, with HTTPS on and Let's Encrypt as the certificate.
5. Press **Deploy**, then open the logs. They show your private admin address and a setup code. If you add or change a domain later, deploy again to apply it.

The tables are made on first start, and updated by later versions. If the database can't be reached, the site waits a minute, then stops with the reason in the log.

**What to back up.** Everything is in Postgres, uploaded images included, except one key. That key locks your saved tokens, so a copy of the database alone doesn't give them away. It is made on first run and kept in the `hub-data` volume. To hold it yourself, set `APP_KEY` to a long random text before the first start. Lose the key and you only have to add your tokens and accounts again.

It needs a server that stays on, because it syncs, posts and answers by itself, and only one copy should run on a database. GitHub Pages can't run it. Without Dokploy, run `docker network create dokploy-network`, fill in `.env`, run `docker compose up -d --build` in this folder and point an HTTPS proxy at port 4310 of the container.

## First ten minutes

1. **Settings, General, GitHub.** Press "Create the token on GitHub", choose all repositories, paste the token back.
2. **Repos.** Sync, then approve what visitors may see. A new install shows nothing until you do.
3. **Settings, General.** Connect ChatGPT and fill in your social links.
4. **Social, Accounts.** Connect accounts. Each starts by suggesting replies and waiting for you.
5. **Settings, Search engines.** Add your Google and Bing codes, then submit `/sitemap.xml`.

## Where the admin is

The site and the admin are one app on one address. Visitors see no link to the admin, and `/admin` answers "not found". The address is made up on first run (something like `/door-3f9a1c…`), kept in the database and printed in the log each time the server starts. Set `ADMIN_PATH` to choose your own. Once you sign in, the site's menu shows you, and only you, an Admin link. The address only hides the door. What locks it is your password, the limit on wrong tries, and a private token on every form.

## How publishing works

A repo reaches the site only when it is public on GitHub **and** approved in the admin. Every page, feed, share image, download and AI reply reads through one rule, `LIVE` in `src/projects.ts`. If a repo goes private or disappears, the next sync withdraws its approval. Forks can't be published.

## Issues and feature requests

**Issues** in the admin starts with an overview of every repo with something open: what needs you, problems, feature requests, pull requests, discussions and other issues. Press a number to see just those. Below it is one list of everything, private repos included, with what needs you first. Search, filter and sort it, tick several to change them at once, open one to reply, label, assign or close it, or start a new one.

- Titles, comments, labels and open or closed live on GitHub. Type, priority, stage and private notes live only here.
- Nothing is sent to GitHub unless someone presses a button. ChatGPT can sort, sum up, spot duplicates and draft a reply, but it can't post.
- No public page reads this list.
- It refreshes with each GitHub sync. A webhook with the issues, issue comment and discussion events makes it instant.
- Discussions need a token with the Discussions permission, set to Read-only. They open on GitHub.

## Your repos from the admin

Open a repo to edit its README, files, releases, site page and settings, or make a new repo. Pull requests can be merged from Issues. Renaming, archiving or changing who can see a repo asks you to type its name. There is no delete button on purpose.

The token decides how far this can reach, and GitHub enforces it. Leave Administration off and the settings can't be changed. Leave Contents on read and no file can be.

## README designer

Text you wrote stays exactly as written. Designed parts (header, buttons, feature grid and so on) keep their settings in a comment that GitHub doesn't show, so they open for editing again. If someone edits one by hand on GitHub, their version wins and it becomes plain text.

Headers are animated SVGs with the typeface inside them. They come in light and dark, and hold still for people who ask for less motion. Publishing puts the README and its pictures in one commit, or in a pull request. If the README changed on GitHub meanwhile, nothing is overwritten unless you say so. Pictures go in `.github/readme/`.

- `client/readme/art.ts` draws the pictures, `model.ts` turns parts into Markdown and back, `client/readme.ts` is the editor.
- Badges come from shields.io, contributors from contrib.rocks and the star chart from star-history.com.

## ChatGPT

This uses OpenAI's Sign in with ChatGPT flow for open-source apps, so AI work runs on your Plus or Pro plan. Two things to know:

- OpenAI offers it for open-source projects and personal local use. Make this code public with a license before running it on a server, or use an OpenAI API key instead.
- OpenAI only returns to `127.0.0.1`. On a server, sign in from Settings and paste the address of the page that doesn't load. Or run `bun run chatgpt:connect` at home and upload the file it makes, which is the way OpenAI documents for servers.

## Social platforms

| Platform | Posts | Replies | Watch out for |
| --- | --- | --- | --- |
| Bluesky, Mastodon, Telegram | Yes | Yes | |
| X | Yes | People who mention you | Paid per request, more with a link. X requires written approval for AI replies, so they wait for you until you confirm you have it |
| Threads, Facebook Page, Instagram | Yes | Yes | Needs a Meta app with the listed permissions. Threads tokens last 60 days |
| LinkedIn | Yes | No | Comment access is for approved partners. Tokens last 60 days |
| YouTube | Uploads | Yes | Has its own tab, below |
| Discord | Yes | No | One channel per webhook |
| Postiz bridge | Yes | No | For Reddit, TikTok, Pinterest and others Postiz supports |
| Webhook | Yes | No | For n8n, Zapier or your own code |

**Settings, AI** has a switch for each thing that runs by itself: suggesting replies, sending them (and for which kinds of message), writing and sending new version posts, and writing and publishing news. Sending also needs the account's own permission under **Social, Accounts**. The same page sets a general voice and model, and lets replies, posts, news, issue replies, project pages and README edits each have their own.

An automatic reply goes out only when those switches allow it, the AI is sure enough, finds no risk, links nowhere but here and your GitHub, and stays under the daily limit. Everything else waits in the inbox. If a platform fails midway, the hub asks you to check instead of risking a double post.

## YouTube

The **YouTube** tab runs any number of channels: videos, uploads, thumbnails, playlists, comments and the channel's description. **Setup** walks through making one free Google app. After that, each channel is a Google sign-in.

Google allows each Google Cloud project 10,000 units and 100 uploads a day, shared by every channel on it. `src/youtube.ts` takes the cost of each request from the day's allowance before sending it, and the database refuses to pass your number (**Free limit**, 9,000 units and 20 uploads to start with, never more than 9,500 and 95). Automatic work stops earlier, so some is always left for you. If Google says the limit is reached, nothing more is sent until midnight Pacific time. Use a Google project for this site only, because requests from other apps on it can't be counted here.

Google's limits and costs can change. They were last checked on 2027-01-01 and are at the top of `src/youtube.ts`.

## News

The hub reads RSS and Atom feeds every two hours, picks what matters to people who run their own software, and writes short stories with links to their sources. It works from headlines and summaries only and needs ChatGPT connected. By default every story waits under **News** in the admin until you publish it. You can let it publish by itself under **Settings, AI**, and those stories say so on the page. A story with no source is thrown away.

Only the OpenAI feed was checked when this was built. The others are listed with any error they return, and you can add your own.

## The 3D pages and Blood

| Page | File | What it does |
| --- | --- | --- |
| Home | `client/home.ts` | A universe in the shape of the logo (`universe.ts`): gas marched through a volume, 150,000 orbiting stars and a planet below. Hold it and let go, or scroll, and the film plays. It names no projects |
| Projects | `client/monuments.ts` | Each project's uploaded images as a lit screen over water (`screens.ts`). Until there are some, its symbol in glass |
| News | `client/news.ts` | A light sculpture grown from each story's address, so it's always the same one |
| Lab | `client/lab.ts` | Type a word and four worlds spell it. Share one with `/lab?say=hello` |
| About | `client/about.ts` | The icon comes apart as you read |

They share a stage (`stage.ts`: HDR, bloom, lens and film grain, and on slower machines it thins out the heavy effects first, then sharpness, and brings both back when it can), a lake, glass, a city and a swarm. Without WebGL, on a data saver or with reduced motion, visitors get the same words and links as plain pages.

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

Without `DATABASE_URL`, all of these use SQLite. To run the tests on Postgres as well, point it at an empty database: `DATABASE_URL=postgresql://… bun test`. Queries live in one dialect that both understand (`src/db.ts`).

Projects without images start as a small drawing in `src/glyphs.ts`. White parts become clear glass and lime parts become lime glass. Add one there and it works as an icon, a share image and a sculpture.
