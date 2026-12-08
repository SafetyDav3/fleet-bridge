# The andon light

A three-colour stack light on your desk that shows the whole fleet at a glance:

| Light | Means |
|---|---|
| Red | Something is waiting on you |
| Blue | A release just went live (for a minute) |
| Yellow | Something has gone quiet or stopped answering |
| Green | Work under way, nothing needs you |
| Off | Nothing running |

Fleet calls an address on your network whenever that changes. Put it in Options, Voice and light, Andon light address,
for example `http://andon.local/set?state={state}`. It also writes the state to `%LOCALAPPDATA%\FleetLink\light.json`.

## Build one (about $35)

- ESP32 dev board (any with Wi-Fi), 5 V USB power.
- A 12 V or 24 V LED stack light with red, yellow, green and blue sections (common on Amazon, "LED tower light 4 colour").
- A 4-channel logic-level MOSFET board (or four IRLZ44N with 220 ohm gate resistors and 10 k pull-downs), and a 12 V
  supply for the light. The light's common is usually +12 V; each colour wire goes to a MOSFET drain to switch it to
  ground. Check yours: some are common-ground and need high-side switching.
- Wiring in `andon-light.ino`: GPIO 16 red, 17 yellow, 18 green, 19 blue. Tie the ESP32 ground to the 12 V ground.

Flash `andon-light.ino` with the Arduino IDE (ESP32 board package), after putting your Wi-Fi name and password in it.
It answers at `http://andon.local/set?state=red` and shows its state at `http://andon.local/`.
