# Fleet Link

Connects every Claude session to the Fleet bridge status app on this PC.

- **fleet_post**: post this project's status. Fields merge into the last status (send only what changed, null removes a
  field). It shows on the bridge at once, and the answer carries any new messages from Dave.
- **fleet_replies**: Dave's new notes and taps, handed over once. Cheap enough for every step.
- **fleet_wait**: returns the moment Dave answers or taps a choice (up to 55 s a call; call again to keep waiting).
- **fleet_list**: the projects posting on this PC.

Everything stays in one folder on the PC: `%LOCALAPPDATA%\FleetLink` (or `FLEET_LINK_DIR`). Fleet watches it, copies
posts to GitHub for the phone, and brings phone replies down. No network, no dependencies. Needs Node.js.

## Automatic reports in Claude Code (1.2.0)

In Claude Code on this PC (the terminal or the desktop app's Code tab) the plugin also reports on its own, so Fleet
knows what a session is doing even when Claude forgets to say:

- **You send a prompt**: the session shows as working, with what you asked. Claude is told its Fleet id and handed
  your unread Fleet messages.
- **While it works**: your Fleet messages and check-ins reach it at its next step, and after 10 minutes with no
  report it is reminded to post.
- **It asks you something** (a permission, a yes, your input), a helper's included: Fleet goes red at once with what it
  is asking, and your phone gets a push. Allowing it clears the alert.
- **The turn ends**: it must have posted done or waiting. If it did not, it is asked once; if it still does not,
  Fleet shows "Your turn" with the last thing it said.

Chats on claude.ai cannot run hooks: there the connector's instructions and the report skill ask Claude to report
without being asked.
