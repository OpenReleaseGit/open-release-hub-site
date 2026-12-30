# Glasstide

**The web in clear water.**

A light desktop browser with a floating glass dock, a ChatGPT assistant and a threat monitor that speaks up. Pages are drawn by Chromium. Everything the browser decides is written in [Blood](https://github.com/anomalyco/blood).

Download it for Windows from [Releases](https://github.com/OpenReleaseGit/ai-browser/releases/latest). Early build: see [Not tested](#not-tested).

## What it does

- One dock at the bottom holds your tabs, with live pictures, and the address bar. It shrinks to a single row on websites
- Offers to read terms of service, privacy policies and sign-up pages for you. It marks the worrying parts on the page and explains them in plain words. Nothing is sent to OpenAI until you say yes
- Updates itself. It checks every hour, downloads in the background, and installs on quit only when the file matches its published SHA-256. There is a Check now button in Settings, Updates
- Tabs, sealed (private) tabs, history, bookmarks, downloads, session restore, find, zoom and shortcuts
- Background tabs that pause after a minute and sleep after 30, except for Gmail, Meet and similar sites
- An animated assistant that uses your own OpenAI API key. It can read tabs, downloads, history and settings, and click and type in pages. It asks before risky steps
- About 45 settings, and a page that says what each installed extension is able to do

The threat monitor is on by default, and so is its voice:

- Stops look-alike sites before they load
- Stops pages that copy a harmful command for you to paste
- Warns when a password is reused, or a Google password is typed somewhere else
- Checks what a download really is and holds back disguised programs
- Blocks ads, trackers, miners and known malware addresses. Google's own apps are not filtered
- Notices pages that try to give the assistant orders, and hides keys and card numbers before anything goes to OpenAI

## Layout

| Folder | Holds |
| --- | --- |
| `core/` | The browser's decisions, in Blood |
| `host/` | A C++ layer over the Chromium Embedded Framework: windows, tabs, sound |
| `ui/` | The interface, in plain HTML, CSS and JavaScript |
| `tools/` | Build scripts for Linux and Windows, and the installer |

See [docs/building.md](docs/building.md) to build it.

## Not tested

- Signing in to Gmail, Docs, Meet and other Google sites, and working in them
- The assistant against the real OpenAI service. It has only talked to a stand-in
- Extensions. Tabs use CEF's Alloy style, which supports only part of what Chrome extensions need, so expect some not to work
- Long sessions, many tabs, several screens

The SHA-256 is published next to the installer, so it catches a damaged or swapped download but not someone who takes over this GitHub account. That needs a code-signing certificate, which the files do not have yet.

Gmail, Google Drive and the other product icons are trademarks of Google LLC and are used only as links to those products. Glasstide is not made or endorsed by Google or OpenAI.

Made by [OpenRelease](https://github.com/OpenReleaseGit).
