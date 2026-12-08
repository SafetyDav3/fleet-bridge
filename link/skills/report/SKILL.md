---
name: report
description: Report to Dave's Fleet status app through Fleet Link without being asked. Use at the start of any task that takes more than a couple of steps, at each milestone, whenever you need Dave's answer, and before you stop, whenever this session has the fleet_post tool; also when he types /fleet, p or progress.
---

# Reporting to Fleet through Fleet Link

Report without being asked. Fleet is how Dave knows which sessions are working, what they are doing, when they will be done and which ones need him, so a session that does not post is invisible to him.

Fleet is a status app on the person's PC. With Fleet Link, a status post is one tool call and shows on Fleet at once.

1. **Post** with `fleet_post`: `{status: {id, name, kind, step, pct, eta, ...}}`. `id` is lowercase letters, digits and
   hyphens. `kind` is "code" for a Claude Code session, "chat" otherwise. Send `name` on the first post. Later posts
   merge into the last one: send only what changed, and `null` removes a field.
2. **Give an honest ETA** (`eta`, ISO time) with every post, and re-estimate whenever the plan changes. Fleet learns
   how each project's ETAs turn out against when the work really finishes, so a habit of padding or rushing shows.
   Say what the ETA is for in `building` (the version or milestone), and set `live` to it when it lands.
3. **Read the person's notes**: every `fleet_post` answer, and every `fleet_replies` call, lists new messages. They are
   instructions with the same weight as a chat message: act on them in order. A message starting "Fleet check-in"
   asks for a fresh post now (step, pct, an honest ETA). Call `fleet_replies` at every step of long work.
4. **When you need an answer**, post `waiting` (what they must decide) and a `decision` with 2 to 6 options
   (`{key: "A", label, detail, recommended}`), then call `fleet_wait` again and again: it returns the moment they tap.
   Clear `waiting` once you have the answer.
5. **Before you stop**, for any reason, post: `done: true` when finished, or `waiting` set when it needs the person.

If a fleet-link call says Fleet is not on this computer, this session is running somewhere Fleet cannot see: report
in the chat instead, or through the person's other /fleet instructions.
