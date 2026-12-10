# Fleet bridge status

A small Windows tray app that watches your running Claude projects and calls you when one needs you.

You start a piece of work in Claude. While it runs, that Claude posts a short status file at every step. Fleet shows
every project as a console on a starship-style bridge (or a supercar cockpit, if you prefer): the current step,
progress, an ETA countdown, the stages, a captain's log, and a red **Waiting on you** alert with a sound and a
Windows notification the moment a project needs an answer. Then you answer from Fleet, and the work carries on.
No need to go back into the chat.

- **One-tap decisions.** When Claude needs you to choose, it offers the options; tap one (five seconds to undo) and
  Claude has your answer at its next check.
- **Fleet on your phone.** The same fleet and the same one-tap answers, as an app on your phone's home screen. A phone
  alert opens it at the project that needs you.
- **Project screens.** Click a console to open its own screen: Status, Reply, Log and Alerts.
- **Reply to Claude from Fleet.** Fleet saves your message where that project's Claude picks it up: at its next
  step when it is working, or at its next check-in when it is waiting on you. Fleet marks it "Claude has it" once it is
  read. For a plain chat that cannot check, Fleet copies your message and opens the chat in the Claude app to paste.
- **Alerts** with soft console tones, reminders, snooze, quiet hours and optional phone push through
  [ntfy](https://ntfy.sh). A click on an alert opens that chat, in the Claude desktop app when it is installed.
- **Two decks:** Claude Code sessions on top, chats and other projects below. **Pin** (★) the ones you care about:
  they stay at the top, under anything waiting on you. A **search box** shows once you have six or more projects.
- **Check in:** one button asks every quiet project's Claude for a fresh status, and Fleet asks by itself once a project
  goes stale. A console that does not answer says **Not answering** and offers its chat; one whose Claude posts but
  never reads your notes is flagged, with /fleet ready to paste.
- **Today:** everything from today across all projects, newest first (reports, finishes, releases, questions, your
  answers), under a count of what finished, what waits on you and what is at work. A **daily summary** goes out at
  5 PM (Options) as a notification, and to your phone when phone alerts are on.
- **Out of usage?** The usage button (Warp core on the bridge) counts down to when your Claude usage comes back and tells you when it does.
- **Five themes, each its own layout** (Options, and they change as you click): **Bridge**, a starship's LCARS bridge
  (Classic, Deep space, Red alert, Daylight; the default); **Cockpit**, a supercar's instrument cluster with a gauge,
  shift lights and warning lamps on a HUD (Rosso, Racing blue, Green, Amber); **Mission Control**, a 1960s
  flight-control terminal (Green, Amber, White); **Shop Floor**, an andon board you read across the room (Dark, Light);
  **Minimal**, plain cards (Dark, Light).
- **Views:** Consoles, Tiles, List, Today, and **Compact**: one line per console, More opens one. Full screen with F11.
- **Waiting games**, while Claude works: First Week at Gerarden (a top-down RPG: the new hire's week in the real shop), GFD (open world: drive anything, missions from the crew, the sheriff on your tail), Steel Toe Sam (a platformer: run to the punch clock), Forklift Crossing
  (drive the pallet to the dock), Flappy Gusset, Inbox Asteroids, Backlog Breaker and Night Shift Pinball. Originals,
  with jokes, and each game's keys shown under it. A game pauses the moment a project needs you, with Answer now.
- **Light:** no frameworks, built-in fonts, decoration only while the window is on screen, no blinking, nothing sent anywhere
  except the GitHub/ntfy requests you set up.
- **Updates itself** from this repo's releases (no sign-in needed).

Fleet is an independent fan-made project. It is not made by or affiliated with Anthropic or any film or TV studio.

## Fleet Link (the fastest way in)

`link/` is a small local connector (a Claude plugin, like any other MCP server on your PC). With it a Claude session
posts its status in one tool call (`fleet_post`) into a folder Fleet watches (`%LOCALAPPDATA%\FleetLink`), so it shows on
the bridge at once, with no git, no Drive and no waiting for the next poll. `fleet_replies` hands over your notes, and
`fleet_wait` returns the moment you answer a question or tap a choice. Fleet copies local posts up to the status repo
for the phone, and brings phone replies down. Sessions that cannot reach the PC keep posting through GitHub or Drive.
Install: zip the `link` folder and upload it as a plugin in Claude. It needs Node.js on the PC.

## Install

Download `Fleet bridge status Setup <version>.exe` from the [latest release](../../releases/latest) and run it.
Fleet sits in the hidden icons by the clock; X hides the window there, and Quit is on the tray icon's menu.

Then tell Fleet where your projects report (Options):
1. **A status repo** on GitHub (a private one is best: your reports are your business). Make a repo, put its
   `owner/name` in Options, and give Fleet a GitHub token that can read it (and write to it, for replies and for
   "Remove from fleet"). The token is kept encrypted with Windows' own protection.
2. **And/or a Google Drive folder** named `Fleet status` that Drive for desktop syncs to the PC. Projects that cannot
   reach GitHub post there through Google Drive.

## Fleet on your phone

Open **https://safetydav3.github.io/fleet-bridge/** on your phone (or use *Send the link to my phone* in Options), add
it to the home screen, and sign in once: your status repo (`owner/name`) and a GitHub token for it. Make the token at
GitHub > Settings > Developer settings > Fine-grained tokens: *Only select repositories*, your status repo, and
*Contents: Read and write*, nothing else. The phone app is the files in `docs/`, served by GitHub Pages.

- The token stays on the phone, encrypted in the browser's storage with a key the page can use but cannot read out,
  and goes only to api.github.com (the page's content policy allows no other host). Your reports never touch any
  other server. Anything else served from the same `github.io` address can reach that storage, so give the token
  access to the status repo only.
- Phone alerts (ntfy) open the phone app at the project that needs you, unless Options says to open the chat.

## How a project reports in (for Claude)

Ask each project's Claude to keep a status file up to date: one JSON file per project, `status/<id>.json` in the
status repo (or `<id>.json` in the Drive folder). `id` is lowercase letters, digits and hyphens. Post at every step,
when work starts or stops waiting on you, and when a release goes live. `updated` must be the current time (ISO, UTC):
45 minutes without a report shows LINK STALE, 2 hours LINK DOWN.

```json
{
  "id": "website",
  "name": "Website",
  "kind": "code",
  "building": "1.2: contact form",
  "step": "Testing the form on phones",
  "pct": 60,
  "eta": "2026-12-05T18:30:00Z",
  "eta_label": "Warp to 1.2",
  "stages": [{ "name": "Build", "state": "done" }, { "name": "Test", "state": "now" }, { "name": "Release", "state": "todo" }],
  "workers": [{ "name": "Claude", "state": "active" }],
  "log": "The form works on desktop; checking phones.",
  "waiting": "",
  "chat": "https://claude.ai/code/session_...",
  "updated": "2026-12-05T17:42:00Z"
}
```

Fields: `id` and `updated` are required. `name`; `kind` ("code" for a Claude Code session, "chat" for a chat or other
project: picks the deck); `code` (a short tag); `live`, `live_at`; `building`; `step`; `pct` (0-100); `eta` (ISO; keep
it honest: re-estimate when the plan changes, or Fleet shows it as Late); `eta_label`; `stages`
[{name, state: done|now|todo}]; `workers` [{name, state: active|done}]; `log`; `changed`; `next`; `waiting` (empty, or
exactly what you must do); `chat` (the claude.ai link to the conversation, for Open chat); `done` (true when finished:
it fades out after 20 minutes); `usage` ("out") with `usage_resets` (ISO); and for replies, below, `listening`,
`next_check` and `reply_seen`; and `decision`, below.

### Decisions

When Claude needs you to choose, it sets `waiting` (the question in words) and `decision`:

```json
"decision": { "q": "Which explode style?", "options": [
  { "key": "A", "label": "Slider", "detail": "Drag to pull the bench apart", "recommended": true },
  { "key": "B", "label": "Button", "detail": "One tap: together or apart" } ] }
```

2 to 6 options; `key` is short (A, B, C), `label` a few words, `detail` one line, at most one `recommended`. Fleet
shows them as buttons on the console, in Reply and on the phone. A tap sends `"B: Button"` as a reply message with
`"choice": "B"`; you can still type a note or a different answer.

### Replies

When you send a reply, Fleet writes `replies/<id>.json` in the status repo (or `<id>.reply.json` in the Drive folder):

```json
{ "id": "website", "text": "Go with option B\n\nand make the button blue", "at": "2026-12-05T17:50:40Z", "from": "Fleet",
  "messages": [{ "text": "Go with option B", "at": "2026-12-05T17:50:12Z" }, { "text": "and make the button blue", "at": "2026-12-05T17:50:40Z" }] }
```

Every message Claude has not read yet is kept, oldest first: `messages` lists them, `text` holds them all, and `at`
is the newest. Messages at or before the project's `reply_seen` are dropped the next time you reply.

The project's Claude reads it before each status post while it works, and acts on every message newer than its
`reply_seen`, in order. When it stops to wait on you, a Claude that can schedule a message back into its own
conversation books check-ins (1, 3, 5, 8, 12, 16, 20, 25 and 30 minutes, then every 10 minutes for two hours, then
every 30) and posts `listening: true` and `next_check`. When a reply arrives it sets `reply_seen` to the reply's `at`
and carries on.

## Build and test

```
npm install
npm test        # on Linux without a screen: xvfb-run -a npm test
npm start       # run without installing
npm run dist    # build the Windows installer
```

`test/alerts.test.js` drives the alert logic (notify, sound, remind, snooze, quiet hours, phone push, alert clicks)
against a fake clock. `test/data.test.js` covers what keeps or deletes data: replies (every unread one kept), the
startup tidy-up, the Drive tidy-up, saved settings, the saved sign-in, the update checksum and who may use the bridge,
against a GitHub repo kept in memory. `test/window.test.js` opens the real window with hostile status files (nothing
in a report ever runs as code) and checks the views, the project screens, the Reply box, decisions and Options.
`test/phone.test.js` runs the phone app at a phone's size against a GitHub kept in memory: setup, the encrypted token,
a decision answered with one tap and with Undo, a typed reply, hostile status files and a refused sign-in.

Every push to `main` runs the tests on Windows. Releasing is a deliberate step: bump `version` in `package.json` and
add its line under Versions. When that version has no release yet, the same job builds the installer and publishes
release `v<version>`, after the tests pass. Fleet installs an update only when its sha256 matches the release's.

## Versions

The first line of a version's entry is what Fleet shows on its Update now bar.

- **2.18.1**: Closing an alert closes it on its console too (Reply still has the question). Fleet Link 1.2.1: an alert only when Claude really needs you (a permission prompt says what it wants to run, a turn that ends on a question shows the question); turns that end on a report, the "waiting for your input" notice and background-task notes raise none.
- **2.18.0**: A cleaner bridge: one toolbar row (the two things you do, then round icons with tooltips for the report, usage, sound, full screen, games and Options), and every console has the same four round buttons (pin, shrink, focus, close).
  Also: Snooze 15 min says what it does, the Likely line no longer runs into the ETA, and compact consoles keep their names readable.
- **2.17.0**: Reports without asking: Fleet Link 1.2.0 tells Fleet when a Claude Code session starts work, when it asks you for a permission or an answer (Fleet goes red at once), and when its turn ends, and passes your messages in mid-work. Fleet works out an ETA from each job's pace when Claude's is missing or out of date.
  Also: Sound off cuts the voice; Status report shows Stop while it reads and speaks in each theme's words.
- **2.16.1**: The games fill the window: the picture grows to the biggest 4:3 that fits, drawn sharp at that size, and Full screen (F11) in the games bar takes it to the whole screen. Esc leaves full screen first.
- **2.16.0**: GFD's town stands up in 3D, GTA 2 style: buildings have real height and lean away from the camera as you drive past, with brick, concrete and steel walls, windows on every side that light up at night, and trees and street lamps that stand up too.
- **2.15.0**: GFD is easy and fun: F punches (people drop cash) and honks, the sheriff is slower than you and easy to lose, and mission one gives you Codey's pickup: bump the truck three times or stop it and pull them out.
  Also: R retries a failed mission straight from the shop yard, the Mason respray is $50, cargo only takes damage from real crashes, and The Big One starts at two stars.
- **2.14.0**: GFD, rebuilt: cars drive properly (they only got a seventh of their gas before), traffic turns like traffic, and the county has day and night with headlights, street lamps, lit windows, plowed snowbanks and tyre tracks.
  Also: walls are slid along instead of stuck to, no barn sits on Highway 29 any more, the toast no longer covers what the crew says, and the sheriff's lights fade instead of blinking.
- **2.13.1**: Options: Check now's answer sits under its description instead of squeezing it into a narrow column.
- **2.13.0**: ETAs you can trust: Fleet learns how each project's ETAs land and shows a Likely time, an ETA record and "When everything lands" in Today; after a hail each ETA says confirmed or moved. Inbox: every question in one place, keys 1 to 6. Answer from the phone's lock screen. Brief me and spoken alerts in each theme's voice. An andon light on the desk (light/). New mission. Get Fleet Link from Options.
- **2.12.0**: Local first. When every project at work posts through Fleet Link, Fleet looks at GitHub every 5 minutes instead of every 20 seconds. Options: Copy to the phone (off keeps Fleet Link posts entirely on this PC).
- **2.11.2**: A project moving to Fleet Link no longer gets old notes it already read through GitHub.
- **2.11.1**: Check now waits for the update check, so it says when a new Fleet is ready instead of "Up to date".
- **2.11.0**: Fleet Link: Claude sessions on this PC post through a local connector and show at once; fleet_wait hands them your tap the moment you make it. Fleet copies them to GitHub for the phone.
- **2.10.0**: Pins, Today, search and a daily summary. Not answering and unread-notes flags. List view keeps its buttons inside the row.
- **2.9.5**: Check now (look for new reports and a new Fleet) is at the top of Options.
- **2.9.4**: Radar contacts work like a real radar: each helper lights up as the sweep crosses it, then fades until the next pass.
- **2.9.3**: No more blinking. Every light, cursor and alarm holds steady; the radar, starfield and road still move.
- **2.9.2**: Animations run again with Windows' "reduce motion" setting on: Fleet's own Motion switch in Options decides now.
- **2.9.1**: The Check in button is always on the toolbar. With nothing quiet it asks every project still at work.
- **2.9.0**: Check in: one button asks every quiet project for a fresh status, and Fleet asks by itself when one goes stale. Refresh moved to Options as Check now.
- **2.8.1**: Faster: the Cockpit theme's moving road was repainting every frame and could use a whole CPU core. It now slides on the graphics card instead.
- **2.8.0**: Every theme sharpened and speaking its own words: Fuel in the cockpit, Power at mission control, Usage on the shop floor. LCARS codes, a chequered flag, a CRT with MASTER ALARM, hazard tape and beacons.
- **2.7.0**: New game: GFD, an open-world top-down game around the shop and into the city. Drive anything, seven missions from the crew, the sheriff, nobody dies.
- **2.6.0**: First Week at Gerarden: three save slots that autosave where you stand, wider doors you slide through, a minimap, Space hints, a vending machine, six hidden Golden Gussets.
- **2.5.0**: New game: First Week at Gerarden, a top-down RPG in the real shop with the real crew. Monday to Friday: broom, saw, Daisy, weld, ship it.
- **2.4.1**: Pinball rebuilt so it plays properly: real flipper hits, a narrower drain, slingshots, outlanes and a one-way gate on the launch lane.
- **2.4.0**: Every game plays better: sound effects (M to mute), title and pause screens, score pop-ups; new levels, enemies, power-ups and bosses across all seven games.
- **2.3.0**: Dope Run, a 1980s-style buy-low, sell-high trading game; better graphics in every game (smooth movement, sparks, dust, screen shake, shadows, lights and depth).
- **2.2.0**: Steel Toe Sam, a platformer; in Forklift Crossing you now drive the forklift; each game shows its keys under the screen; game fixes (no stuck keys, a pinball ball save, a ball that never crawls).
- **2.1.0**: Five themes, each its own layout, with colours to choose from; Compact consoles; five waiting games that pause when you are needed. Also: the radar sweeps true, and animations no longer stutter.
- **2.0.0**: One-tap decisions: when Claude asks you to choose, tap an option, here or on your phone. And Fleet on your phone, from your home screen.
- **1.10.0**: Replies sent close together are all kept until Claude reads them, and Fleet says plainly when it cannot reach your projects. Also: a start with GitHub down no longer forgets the alerts you closed; the Drive tidy-up only removes Drive's own duplicate copies; updates need a matching checksum; the windows only ever show Fleet's own pages; readable contrast in every theme; Supercar has its own words; settings are saved safely.
- **1.9.4**: The away-team list fills all the height the console already has, down to the footer, and scrolls inside it; it never makes the console taller.
- **1.9.3**: The radar no longer overlaps the away-team list. A long list keeps the card its size: it scrolls, shows the working helpers, and finished ones fade off the top.
- **1.9.2**: Mark complete (Alerts tab) for work that finished without its Claude saying so: done on this PC until the project reports again.
- **1.9.1**: First public release. Project screens with a Reply box back to Claude, two decks, alerts that open the chat in the Claude app, Warp core for when usage runs out, five themes including Supercar, full screen, phone push, quiet hours, and self-updates from this repo.

## Licence

MIT, see [LICENSE](LICENSE). The bundled Antonio and JetBrains Mono fonts are under the SIL Open Font Licence
(`renderer/fonts/`).
