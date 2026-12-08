# Fleet Link

Connects every Claude session to the Fleet bridge status app on this PC.

- **fleet_post**: post this project's status. Fields merge into the last status (send only what changed, null removes a
  field). It shows on the bridge at once, and the answer carries any new messages from Dave.
- **fleet_replies**: Dave's new notes and taps, handed over once. Cheap enough for every step.
- **fleet_wait**: returns the moment Dave answers or taps a choice (up to 55 s a call; call again to keep waiting).
- **fleet_list**: the projects posting on this PC.

Everything stays in one folder on the PC: `%LOCALAPPDATA%\FleetLink` (or `FLEET_LINK_DIR`). Fleet watches it, copies
posts to GitHub for the phone, and brings phone replies down. No network, no dependencies. Needs Node.js.
