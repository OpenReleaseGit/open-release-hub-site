import type { Content } from "../src/projects.ts";
export interface Seed { name: string; pushed: string; rank?: number; glyph?: string; audience?: string; content?: Content; readme?: boolean }
/**
 * Public repos as of 29 December 2026, so the hub has something to show before its first sync.
 * Every one starts unapproved. Copy is written from each project's own README.
 */
export const SEED: Seed[] = [
  { name: "Inkframe-Studio", pushed: "2026-12-30T00:34:43Z", rank: 1, glyph: "manga", audience: "creators", readme: true, content: {
    title: "InkFrame Studio", tagline: "Turn one sentence into a manga chapter or an anime episode.",
    summary: "InkFrame Studio is a free Windows app for writing, casting, drawing and animating your own series. Type an idea and it asks what the story still needs, one question at a time. Characters keep the same face from panel to panel, and the same cast works in manga and anime.",
    seoTitle: "InkFrame Studio: make manga and anime on your PC", seoDescription: "Free Windows app for making manga and anime. Plan the story, keep characters consistent, draw panels, animate scenes and export video up to 4K.",
    category: "MultimediaApplication", platforms: "Windows 10 and 11", requirements: "Nothing to install. The app shows an estimated price before it generates artwork.",
    features: [
      { title: "Characters who stay themselves", text: "Hair, eye and skin colors are locked and go into every art prompt. One drawing becomes a model sheet with every angle and expression." },
      { title: "A story that keeps track", text: "Arcs, chapters, episodes and scripts live in one tree. Rename someone and the new name appears everywhere. Checks look for plot holes." },
      { title: "Direct every panel", text: "Choose the shot, angle, cast, outfit and dialogue, then read the finished pages right to left like a printed book." },
      { title: "Cut a full episode", text: "Move the cast, camera and light on a set, then edit on a timeline with dialogue, music and sound effects. Export up to 4K." }],
    steps: ["Download InkframeStudio.exe.", "Open it on Windows 10 or 11. There's no installer.", "Look through Thirteenth Bell, the example series that comes with the app, or type your own idea."],
    faq: [{ q: "Does InkFrame Studio make manga or anime?", a: "Both. One story and one cast can become a manga chapter, an animated episode, or the two side by side." }, { q: "Can I keep a character looking the same?", a: "Yes. The app locks each character's colors and builds a model sheet, then uses them in every picture." }, { q: "What can I export?", a: "PDF pages or print for manga, and video up to 4K sized for YouTube, Shorts, TikTok, Reels or widescreen." }] } },
  { name: "ByteHole", pushed: "2026-12-30T00:02:26Z", rank: 2, glyph: "hole", audience: "home-labs", readme: true, content: {
    title: "ByteHole", tagline: "A torrent app that turns every download into a planet.",
    summary: "ByteHole is a torrent client for Windows. Downloads circle a black hole and spiral in as they finish. Under the show there's a locked download folder, a VPN guard you can switch on, and one plain sentence that tells you what is slowing a download down.",
    seoTitle: "ByteHole: a torrent client for Windows", seoDescription: "Torrent client for Windows with search across sites, a locked download folder, VPN guard, streaming while you download and a phone remote.",
    category: "UtilitiesApplication", platforms: "Windows",
    features: [
      { title: "Straight answers about speed", text: "One sentence says whether the people sharing, your Wi-Fi, your drive or your internet plan is holding you back." },
      { title: "A locked folder", text: "Only ByteHole can add, change or delete files in its folder, and Windows refuses to run programs from it." },
      { title: "VPN guard", text: "Switch it on and torrents stop the moment your VPN drops." },
      { title: "Watch while it downloads", text: "Press play before the rest has arrived, and pick only the files you want." },
      { title: "Orbit view", text: "See downloads circle the black hole, or press Tab for a plain list with speed, size and finish time." }],
    steps: ["Download ByteHole-Setup.exe.", "Open it and press Install.", "Paste a magnet link, drop in a torrent file, or search from the bar at the top."],
    faq: [{ q: "Is every download safe?", a: "No app can promise that. ByteHole warns you about programs hiding in media downloads and can run a Defender scan, but only open files you trust." }, { q: "Can I check downloads from my phone?", a: "Yes. Scan a code to check, pause or add downloads through a free Cloudflare Tunnel. It needs no account." }] } },
  { name: "PrintHarbor", pushed: "2026-11-07T13:56:08Z", rank: 3, glyph: "printer", audience: "home-labs", readme: true, content: {
    title: "PrintHarbor", tagline: "Email a document and it comes out of your printer.",
    summary: "PrintHarbor is a self-hosted print console. It watches one mail folder, converts what arrives to PDF and sends it to your printer through CUPS. You can also upload from the browser, retry failed jobs and see what happened to each one.",
    seoTitle: "PrintHarbor: self-hosted email to print", seoDescription: "Print by email from your own server. Self-hosted CUPS console with browser uploads, sender rules, job history and Tailscale support. Runs in Docker.",
    category: "UtilitiesApplication", platforms: "Docker, or Python 3.12 with CUPS", requirements: "A host that can reach your printer, and an IMAP mailbox with an app password if you want to print by email.",
    features: [
      { title: "Print by email", text: "Send a document to your mailbox. Put DUPLEX or COPIES=2 in the subject to change how it prints." },
      { title: "Your rules on who can print", text: "Add a sender list, a subject PIN or a required address. Leave a field blank to turn that check off." },
      { title: "Handles office files", text: "Upload PDF, images, plain text, DOCX, XLSX, ODT or ODS. LibreOffice does the conversion." },
      { title: "Printers on another network", text: "Each printer can join your tailnet with its own hostname and address." }],
    steps: ["Copy .env.example to .env and set ADMIN_PASSWORD and SESSION_SECRET.", "Run docker compose up -d --build.", "Open http://127.0.0.1:8765 on the Docker host and add your printer by IP address."],
    faq: [{ q: "Which printers work?", a: "PrintHarbor reads the printer over IPP, port 9100 and SNMP and picks a matching driver. If none matches, it uses the printer's own IPP description." }, { q: "Will it print old email?", a: "No. Mail already in the folder isn't imported. Only new messages are printed." }] } },
  { name: "UPort", pushed: "2026-10-13T04:20:36Z", rank: 4, glyph: "tv", audience: "home-labs", readme: true, content: {
    title: "UPort", tagline: "Your UniFi cameras, doors and doorbell on the TV.",
    summary: "UPort is a third-party TV app for a compatible UniFi Protect, Access and Network site. Watch cameras, look back through recordings and unlock a door from the sofa. It opens in demo mode, so you can explore before you connect a console.",
    seoTitle: "UPort: UniFi Protect on Android TV and Fire TV", seoDescription: "Watch UniFi Protect cameras on Android TV, Google TV or Fire TV. Live view, playback, doorbell popups, door unlock and a camera wall screensaver.",
    category: "SecurityApplication", platforms: "Android TV, Google TV and Fire TV", requirements: "Android 8 or later (SDK 26), and a computer with adb to install it.",
    features: [
      { title: "Live view and playback", text: "Watch every camera or just one, and browse recorded footage from the NVR." },
      { title: "Doorbell on top of the show", text: "Camera and doorbell popups appear over whatever is playing, with spoken headlines and quiet hours." },
      { title: "Unlock a door", text: "See access events and open a door after a second confirmation." },
      { title: "Keys stay on the TV", text: "The console address and API keys are stored in the Android Keystore." }],
    steps: ["Turn on ADB debugging on the TV.", "Connect from your computer with adb connect and the TV's IP address.", "Install the APK with adb install -r UPort.apk.", "Explore in demo mode, then add your console in Settings."],
    faq: [{ q: "Is UPort made by Ubiquiti?", a: "No. It's an independent, third-party app." }, { q: "Is it on Google Play or the Amazon Appstore?", a: "No. You install the APK yourself over ADB." }] } },
  { name: "DORINC", pushed: "2026-12-18T00:48:14Z", rank: 5, glyph: "van", audience: "small-business", readme: true, content: {
    title: "DORINC", tagline: "Invoices, vehicles and fleet billing for repair shops.",
    summary: "DORINC is self-hosted software for service shops. It keeps customers, vehicles, service logs, invoices and payments together, and gives customers a portal of their own.",
    seoTitle: "DORINC: self-hosted repair shop invoicing", seoDescription: "Self-hosted invoice and fleet billing software for repair shops. Customers, vehicles, service logs, parts and labor catalog, PDFs and a customer portal.",
    category: "BusinessApplication", platforms: "Docker Compose", requirements: "A PostgreSQL database and a domain. It's set up for Dockploy.",
    features: [
      { title: "Invoices and payments", text: "Build invoices from a parts and labor catalog, record payments and create PDFs." },
      { title: "Every vehicle's history", text: "Track customers, vehicles and whole fleets with service logs." },
      { title: "Customer portal", text: "Give customers one place to see their account." },
      { title: "Your own template", text: "Design the invoice layout inside the app." }],
    steps: ["Create a PostgreSQL database.", "Deploy the repo with Docker Compose and set PORT and APP_URL.", "Open /setup on your domain and follow the wizard."],
    faq: [{ q: "Does it include a database?", a: "No. You connect your own PostgreSQL database in the setup wizard." }] } },
  { name: "Stream-Manager", pushed: "2026-10-13T04:37:40Z", rank: 6, glyph: "camera", audience: "home-labs", readme: true, content: {
    title: "Stream Manager", tagline: "One steady ONVIF camera, whatever the source.",
    summary: "Stream Manager is a Home Assistant add-on. It publishes a camera, an RTSP address, an existing ONVIF stream or a still image as one ONVIF camera whose address never changes. Rules can switch the picture when a Home Assistant entity changes.",
    seoTitle: "Stream Manager: ONVIF proxy for Home Assistant", seoDescription: "Home Assistant add-on that publishes any RTSP, ONVIF or Home Assistant camera as one stable ONVIF camera, with rules to switch the picture.",
    category: "HomeApplication", platforms: "Home Assistant add-on",
    features: [
      { title: "Addresses that don't move", text: "Change the picture source and the RTSP and ONVIF addresses stay the same." },
      { title: "Rules from Home Assistant", text: "Show the live camera while a switch is on and a still image while it's off." },
      { title: "Across networks", text: "Pull a source from one network and announce the camera on another." },
      { title: "Output you choose", text: "Set the resolution, frame rate, bitrate and H.264 profile. ONVIF reports the same values." }],
    steps: ["In Home Assistant, open Settings, Apps, Add-on store, then Repositories.", "Add the Stream Manager repository address.", "Install Stream Manager and open its panel."],
    faq: [{ q: "Does it support PTZ?", a: "No. There's no PTZ, Profile T, events or multicast RTP." }, { q: "Is it an official Home Assistant project?", a: "No. It's independent and isn't affiliated with Home Assistant or ONVIF." }] } },
  { name: "ShowcaseAI", pushed: "2026-12-30T00:49:30Z", rank: 10, glyph: "film", audience: "creators", readme: true, content: { title: "ShowcaseAI", tagline: "Give it a repo and get back a finished demo film.", summary: "ShowcaseAI is a free Windows app that runs your app, films it, writes the script, reads it out and cuts the film. The camera moves in on what matters and the waiting is cut out.", seoTitle: "ShowcaseAI: make a demo video from a repo", seoDescription: "Free Windows app that runs your software, films it, writes and narrates a script and edits a finished demo video from a repo address.", category: "MultimediaApplication", platforms: "Windows 10 and 11" } },
  { name: "ai-browser", pushed: "2026-12-30T00:45:54Z", rank: 11, glyph: "tide", audience: "creators", readme: true, content: { title: "Glasstide", tagline: "A light desktop browser with a floating glass dock.", summary: "Glasstide keeps tabs and the address bar in one dock at the bottom of the window. It offers to read terms and privacy policies for you and marks the worrying parts, and nothing is sent to OpenAI until you say yes. It's an early build.", seoTitle: "Glasstide: a light Windows browser with a glass dock", seoDescription: "Early desktop browser for Windows with a floating dock, sealed private tabs, sleeping background tabs and an assistant that asks before it reads.", category: "UtilitiesApplication", platforms: "Windows" } },
  { name: "home-weather", pushed: "2026-12-24T21:32:52Z", rank: 12, glyph: "weather", audience: "home-labs", readme: true, content: { title: "Home Weather", tagline: "A full-screen weather panel for Home Assistant.", summary: "Home Weather adds a full-screen panel to Home Assistant with animated conditions, a 7-day forecast, radar, NWS alerts and a hurricane tracker. It can read alerts out loud on your speakers.", seoTitle: "Home Weather: Home Assistant weather panel", seoDescription: "Home Assistant weather integration with animated conditions, 7-day forecast, radar, NWS alerts, hurricane tracking and spoken announcements.", category: "HomeApplication", platforms: "Home Assistant (HACS)" } },
  { name: "HA-ConEd", pushed: "2026-12-19T17:41:44Z", rank: 13, glyph: "bolt", audience: "home-labs", readme: true, content: { title: "HA-ConEd", tagline: "Your Con Edison bills and balance in Home Assistant.", summary: "HA-ConEd is a Home Assistant add-on that connects your Con Edison account. It brings in bills, balance, payments and optional meter usage, and publishes them as MQTT entities.", seoTitle: "HA-ConEd: Con Edison add-on for Home Assistant", seoDescription: "Home Assistant add-on for Con Edison customers. See bills, balance, ledger and optional meter usage as MQTT entities on your own server.", category: "HomeApplication", platforms: "Home Assistant add-on" } },
  { name: "Home-Delivery", pushed: "2026-11-26T10:56:06Z", rank: 14, glyph: "parcel", audience: "home-labs", readme: true, content: { title: "Home Delivery", tagline: "Track USPS, UPS and FedEx parcels in Home Assistant.", summary: "Home Delivery follows your packages across USPS, UPS and FedEx and announces when something is out for delivery. It can also show scanned images of incoming mail from USPS Informed Delivery.", seoTitle: "Home Delivery: package tracking for Home Assistant", seoDescription: "Track USPS, UPS and FedEx packages in Home Assistant, see USPS Informed Delivery mail scans and hear announcements when parcels arrive.", category: "HomeApplication", platforms: "Home Assistant add-on" } },
  { name: "YardLink", pushed: "2026-12-20T01:25:25Z", rank: 15, glyph: "yard", audience: "small-business", readme: true, content: { title: "Yard Link", tagline: "Container and yard management for drayage fleets.", summary: "Yard Link is an iPhone app backed by a server your company hosts. Drivers log pickups, drop-offs, swaps and inspections, and dispatch sees every container and chassis on one timeline.", seoTitle: "Yard Link: drayage yard management for iPhone", seoDescription: "Self-hosted container and yard management for drayage fleets. Trips, equipment history, dispatch tasks and DVIR inspections in an iPhone app.", category: "BusinessApplication", platforms: "iPhone, with a self-hosted server" } },
  { name: "CreditOS", pushed: "2026-11-05T03:10:47Z", glyph: "shield" }, { name: "Vermin-Assistant", pushed: "2026-11-11T21:53:06Z" }, { name: "Envelope-Studio", pushed: "2026-11-02T00:05:45Z", glyph: "envelope" }, { name: "Home-Energy", pushed: "2026-12-29T19:45:33Z", glyph: "bolt" },
  { name: "Sensible-Logistics", pushed: "2026-10-28T19:19:32Z" }, { name: "uber-eats-order-tracker", pushed: "2026-10-12T00:12:30Z" }, { name: "decibels", pushed: "2026-09-19T08:30:33Z" }, { name: "TripBuddy", pushed: "2026-08-17T05:55:27Z" }, { name: "VoiceLab", pushed: "2026-03-01T15:44:41Z" }, { name: "Home-Climate", pushed: "2026-03-16T06:15:51Z" },
];
export const DEMO_LIVE = ["Inkframe-Studio", "ByteHole", "PrintHarbor", "UPort", "DORINC", "Stream-Manager", "ShowcaseAI", "ai-browser", "home-weather", "HA-ConEd", "Home-Delivery", "YardLink"];
