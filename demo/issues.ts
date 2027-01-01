/** Made-up issues for the local preview only, so the Issues page has something to sort. None of these are real reports. */
const d = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const S: [repo: string, title: string, body: string, labels: string[], age: number, comments: number, votes: number, extra?: { priority?: number; stage?: string; closed?: boolean; pr?: boolean; talk?: boolean; team?: boolean }][] = [
  ["PrintHarbor", "Print jobs stay in the queue after CUPS restarts", "**Sample issue**\n\n1. Send a PDF\n2. Restart CUPS\n3. The job never leaves the queue\n\nExpected it to retry on its own.", ["bug"], 1, 0, 3, { priority: 2 }],
  ["Inkframe-Studio", "Feature request: export a chapter as CBZ", "**Sample issue**\n\nA CBZ export would let me read finished chapters in my usual comic app.", ["enhancement"], 2, 4, 14, { priority: 3, stage: "planned" }],
  ["ByteHole", "Crash when a download folder is on a missing drive", "**Sample issue**\n\nThe app closes if the external drive is unplugged. It should pause instead.", ["bug"], 0.4, 0, 6, { priority: 1, stage: "doing" }],
  ["UPort", "Support for two consoles at once", "**Sample issue**\n\nI have two sites and would like to switch between them from the remote.", ["enhancement"], 6, 2, 9],
  ["Stream-Manager", "How do I set a different port?", "**Sample issue**\n\nPort 8080 is taken on my server.", [], 3, 0, 0],
  ["home-weather", "Show wind in knots", "**Sample issue**\n\nPlease add knots as a unit option.", ["enhancement"], 12, 1, 5, { priority: 4 }],
  ["HA-ConEd", "Login fails after the utility changed its sign-in page", "**Sample issue**\n\nSince this week the add-on can't sign in. Log says the form was not found.", [], 0.8, 0, 11],
  ["Inkframe-Studio", "Fix panel order for right-to-left pages", "**Sample pull request**", [], 1.5, 1, 1, { pr: true }],
  ["DORINC", "Clean up the invoice print styles", "**Sample issue**\n\nTotals wrap onto a second page.", ["task"], 9, 0, 0, { team: true, stage: "planned" }],
  ["ShowcaseAI", "Would be nice to add my own music", "**Sample issue**\n\nLet me drop in an MP3.", [], 4, 3, 7, { stage: "waiting" }],
  ["Stream-Manager", "What cameras is everyone running?", "**Sample discussion**", ["General"], 5, 6, 4, { talk: true }],
  ["Home-Delivery", "Parcel count is wrong across midnight", "**Sample issue**", ["bug"], 20, 2, 1, { closed: true }],
];
export const ISSUES = S.map(([repo, title, body, labels, age, comments, votes, x = {}], i) => ({ repo, priority: x.priority ?? 0, stage: x.stage ?? "", raw: { id: 9_000_000 + i, number: 10 + i, title, body, labels, comments, reactions: { "+1": votes }, user: { login: x.team ? "sample-maintainer" : `sample-user-${i + 1}` }, author_association: x.team ? "MEMBER" : "NONE", state: x.closed ? "closed" : "open", state_reason: x.closed ? "completed" : null, created_at: d(age + 2), updated_at: d(age), closed_at: x.closed ? d(age) : null, ...(x.pr ? { pull_request: {} } : {}), ...(x.talk ? { discussion: true } : {}) } }));
