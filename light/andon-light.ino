// Fleet andon light: an ESP32 that drives a 4-colour stack light from Fleet's state.
// GET /set?state=red|yellow|green|blue|off   (Fleet calls this when the fleet's state changes)
// GET /                                       (shows the current state)
// Every state is a steady light: nothing blinks once it is on Wi-Fi.
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>

const char* WIFI_NAME = "your-wifi";
const char* WIFI_PASSWORD = "your-password";
const int PIN_RED = 16, PIN_YELLOW = 17, PIN_GREEN = 18, PIN_BLUE = 19;

WebServer server(80);
String state = "off";

void show(const String& s) {
  digitalWrite(PIN_RED, s == "red");
  digitalWrite(PIN_YELLOW, s == "yellow");
  digitalWrite(PIN_GREEN, s == "green");
  digitalWrite(PIN_BLUE, s == "blue");
  state = s;
}

void setup() {
  for (int p : {PIN_RED, PIN_YELLOW, PIN_GREEN, PIN_BLUE}) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  show("yellow");                                    // steady yellow until it is on Wi-Fi
  while (WiFi.status() != WL_CONNECTED) delay(300);
  show("off");
  MDNS.begin("andon");   // http://andon.local
  server.on("/set", []() {
    String s = server.arg("state");
    if (s == "red" || s == "yellow" || s == "green" || s == "blue" || s == "off") { show(s); server.send(200, "text/plain", s); }
    else server.send(400, "text/plain", "state must be red, yellow, green, blue or off");
  });
  server.on("/", []() { server.send(200, "text/plain", "Fleet andon light: " + state); });
  server.begin();
}

void loop() { server.handleClient(); }
