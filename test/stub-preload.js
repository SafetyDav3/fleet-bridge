// A stand-in for preload.js in the window test: the page talks to this instead of the app.
let cb = null;
const settings = { quietOn: false, quietFrom: '21:00', quietTo: '06:00', sound: true, soundName: 'console', volume: 50, remindMinutes: 10, pushTopic: '', pushAfterMinutes: 10,
  pushDetail: false, pushServer: 'https://ntfy.sh', checkUpdates: true, openChatIn: 'app', doneChime: false, notifications: true, theme: 'bridge', view: 'consoles', motion: true,
  closeToTray: true, startWithWindows: true, startHidden: false, alwaysOnTop: false, pollSeconds: 20, staleMinutes: 45, downMinutes: 120, fadeMinutes: 20, repo: 'x/y', driveFolder: '' };
window.fleet = {
  onStatus: f => { cb = f; }, onChime() {}, getSettings: async () => ({ settings, version: 'test', build: { build: '0' } }), setSettings: async s => s,
  openOptions() {}, refresh: async () => (await new Promise(r => setTimeout(r, 300)), { ok: true, changed: 2, update: '', at: Date.now() }), newMission: async m => (window.__mission = m, m.name ? { ok: true, id: 'x', where: m.where } : { ok: false, error: 'Give it a name and say what to do.' }), openUrl(u) { window.__opened = u; }, pin(id, on) { window.__pinned = [id, on]; }, summaryNow: async () => ({ text: 'x' }), checkIn: async ids => (window.__checked = ids, { ok: true, sent: ids.length, failed: 0 }), hide() {}, quit() {}, dismiss() {}, ack() {}, restore() {}, setView() {}, removeProject: async () => ({ ok: true }),
  openChat() {}, snooze() {}, setPower(t) { window.__power = t; }, powerHintNo() {}, seenUpdated() {}, setMute() {}, setToken: async () => ({ ok: true }), signInState: async () => ({ ok: true, how: 'GitHub CLI' }), chatTarget: async () => ({ app: true, how: 'Claude' }), markDone(id, u) { window.__marked = [id, u]; }, sendReply: async (id, text, how, choice) => { window.__sent = [id, text, how, choice]; return { ok: true, saved: 'github', at: new Date().toISOString() }; }, installUpdate() {}, testPush: async () => ({ ok: true }),
};
window.__push = p => cb && cb(p);
