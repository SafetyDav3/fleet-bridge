// When does Fleet notify, sound, remind and push? Drives main.js with a stand-in for Electron and a fake clock.
// Run: node test/alerts.test.js
const Module = require('module'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');

const ROOT = path.join(__dirname, '..');
process.env.FLEET_LINK_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fleet-link-test-'));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-test-'));
const opened = []; let protoApp = '';
const waitOpen = async () => { for (let i = 0; i < 150 && !opened.length; i++) await new Promise(r => setTimeout(r, 100)); };
const sent = [], notes = [], pushes = [], status = [];
let ready;
const webContents = { send: (ch, d) => { if (ch === 'chime') sent.push(d); if (ch === 'status') status.push(d); }, on() {}, once() {}, isLoading: () => false, setWindowOpenHandler() {} };
const win = { isDestroyed: () => false, isVisible: () => false, isFocused: () => false, isMinimized: () => false, isMaximized: () => false, setAlwaysOnTop() {},
  setOverlayIcon() {}, removeMenu() {}, loadFile() {}, on() {}, maximize() {}, getBounds: () => ({}), getNormalBounds: () => ({}), webContents };
const electron = {
  app: { getPath: () => userData, getVersion: () => '1.5.0', isPackaged: false, setLoginItemSettings() {}, commandLine: { appendSwitch() {} },
    requestSingleInstanceLock: () => true, getApplicationNameForProtocol: () => protoApp, on() {}, setAppUserModelId() {}, whenReady: () => ({ then: f => (ready = f) }), quit() {} },
  BrowserWindow: function () { return win; },
  Tray: function () { return { setImage() {}, setToolTip() {}, setContextMenu() {}, on() {} }; },
  Menu: { buildFromTemplate: () => ({}) },
  Notification: Object.assign(function (o) { const h = {}; o.fire = ev => h[ev] && h[ev](); notes.push(o); return { on(ev, f) { h[ev] = f; }, show() {} }; }, { isSupported: () => true }),
  clipboard: { writeText: t => { global.__clip = t; } }, ipcMain: { handle(n, f) { (global.__ipc = global.__ipc || {})[n] = f; }, on() {} }, nativeImage: { createFromPath: () => ({}) }, shell: { openExternal: async u => { opened.push(u); } }, screen: { getAllDisplays: () => [] },
  safeStorage: { isEncryptionAvailable: () => false },
  net: { fetch: async (url, o) => { if (/ntfy/.test(url)) { pushes.push({ url, ...o }); if (/-answer\/json/.test(url)) return { ok: true, text: async () => (global.__answers || []).map(m => JSON.stringify(m)).join('\n') }; return { ok: true }; } throw new Error('offline'); } },
};
const load = Module._load;
Module._load = (r, ...a) => (r === 'electron' ? electron : load(r, ...a));
const src = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8') +
  '\nmodule.exports = { fleetLight, updateLight, pushToPhone, pollAnswers, qHash, ghDue, setLastGh: t => { lastGh = t; }, mirror, mergeReplyLocal, LINK_STATUS, LINK_REPLIES, setApi: f => { api = f; }, ghCache: () => ghCache, maybeSummary, autoCheckIn, replies: () => replies, sendStatus, set: (p, f) => { projects = p; feed = f; }, settings: () => settings, ack: (id, t) => { acked[id] = t; }, snooze: (id, t, until) => { snoozed[id] = { text: t, until }; }, inQuiet, appLink, power: () => power, powerHint: () => powerState(Date.now()), setPower: p => { power = p; } };';
const m = new Module(path.join(ROOT, 'main.js'));
m.filename = m.id; m.paths = Module._nodeModulePaths(ROOT); m._compile(src, m.filename);
const M = m.exports;
ready();

let t = Date.parse('2026-12-04T15:00:00'); Date.now = () => t;
const S = M.settings();
let passed = 0;
const step = (label, projects, adv, want) => {
  t += adv || 0;
  const a = sent.length, b = notes.length, c = pushes.length;
  M.set(projects, { ok: true, at: t }); M.sendStatus();
  const got = { sound: sent.length - a, notify: notes.length - b, push: pushes.length - c };
  for (const k of Object.keys(want)) assert.strictEqual(got[k], want[k], `${label}: ${k} was ${got[k]}, expected ${want[k]}`);
  passed++;
};
const W = txt => [{ id: 'bench', name: 'Bench', waiting: txt, updated: new Date(t).toISOString() }];

step('first poll, nothing waiting', [], 0, { sound: 0, notify: 0 });
step('a project starts waiting', W('Approve the release'), 0, { sound: 1, notify: 1 });
assert.strictEqual(notes[notes.length - 1].silent, true, 'the notification is silent while Fleet plays its own sound');
step('next poll, same request', W('Approve the release'), 20000, { sound: 0, notify: 0 });
step('9 minutes later', W('Approve the release'), 9 * 60000, { sound: 0 });
step('10 minutes after the first sound', W('Approve the release'), 61000, { sound: 1, notify: 0 });
step('the request changes', W('Pick a colour'), 20000, { sound: 1, notify: 1 });
M.ack('bench', 'Pick a colour');
step('alert closed with X, 30 minutes later', W('Pick a colour'), 30 * 60000, { sound: 0, notify: 0 });
step('answered', [], 20000, { sound: 0 });

// snooze: silent while it lasts, then back as a new alert
step('new request', W('Check the drawing'), 20000, { sound: 1, notify: 1 });
M.snooze('bench', 'Check the drawing', t + 15 * 60000);
step('snoozed, 11 minutes later', W('Check the drawing'), 11 * 60000, { sound: 0, notify: 0 });
step('snooze over', W('Check the drawing'), 5 * 60000, { sound: 1, notify: 1 });

// quiet hours: notification yes, sound no
S.quietOn = true; S.quietFrom = '21:00'; S.quietTo = '06:00';
assert.strictEqual(M.inQuiet(new Date('2026-12-04T22:30:00')), true, '22:30 is inside 21:00-06:00');
assert.strictEqual(M.inQuiet(new Date('2026-12-05T05:59:00')), true, '05:59 is inside 21:00-06:00');
assert.strictEqual(M.inQuiet(new Date('2026-12-05T06:00:00')), false, '06:00 is outside 21:00-06:00');
S.quietFrom = '00:00'; S.quietTo = '23:59';
step('quiet hours, new request', W('Night question'), 20000, { sound: 0, notify: 1 });
S.quietOn = false;

// phone: after pushAfterMinutes, once per request, name only unless pushDetail
S.pushTopic = 'fleet-test-topic-123'; S.pushAfterMinutes = 10;
step('phone: new request', W('Need the steel price'), 20000, { push: 0 });
step('phone: 9 minutes in', W('Need the steel price'), 9 * 60000, { push: 0 });
step('phone: 10 minutes in', W('Need the steel price'), 61000, { push: 1 });
assert.ok(!/steel/.test(pushes[pushes.length - 1].body), 'without pushDetail the request text stays on the PC');
step('phone: later, same request', W('Need the steel price'), 20 * 60000, { push: 0 });
S.pushTopic = '';

// finished work: off by default, then a softer sound and a notification
const D = done => [{ id: 'gusset', name: 'Gusset', step: 'Live', done, updated: new Date(t).toISOString() }];
step('working', D(false), 20000, { sound: 0, notify: 0 });
step('finished, chime off', D(true), 20000, { sound: 0, notify: 0 });
S.doneChime = true;
step('working again', D(false), 20000, {});
const last = D(true);
step('finished, chime on', last, 20000, { sound: 1, notify: 1 });
assert.strictEqual(sent[sent.length - 1].name, 'sensor', 'the finish sound is the soft one');

// nothing changed: the window is not sent a new status
const before = status.length;
M.set(last, { ok: true, at: t + 1 }); M.sendStatus();
assert.strictEqual(status.length, before, 'an unchanged status is not sent again, so the window does not redraw');

// Out of usage: a report can say so; when the time passes, Fleet says power is back (notification + sound)
S.doneChime = false; S.sound = true; S.volume = 50; S.notifications = true;
const U = [{ id: 'bench', name: 'Bench', step: 'Paused', updated: new Date(t).toISOString(), usage: 'out', usage_resets: new Date(t + 2 * 36e5).toISOString() }];
step('a report says usage ran out', U, 20000, { sound: 0, notify: 0 });
assert.ok(M.power() && M.power().source === 'report', 'the report sets the power state');
const U2 = [{ ...U[0], usage: '' }];
step('two hours later, power is back', U2, 2 * 36e5, { sound: 1, notify: 1 });
assert.ok(!M.power(), 'power state clears when the reset time passes');
assert.ok(/usage is back/i.test(notes[notes.length - 1].title), 'the notification says Claude usage is back');
// every running project went quiet within 20 minutes of each other: Fleet asks
const q = new Date(t).toISOString(), q2 = new Date(t - 10 * 60000).toISOString();
M.set([{ id: 'a', updated: q }, { id: 'b', updated: q2 }], { ok: true, at: t });
t += 50 * 60000;
assert.ok(M.powerHint(), 'all consoles quiet at once: ask whether usage ran out');
M.set([{ id: 'a', updated: q }, { id: 'b', updated: new Date(t - 5 * 60000).toISOString() }], { ok: true, at: t });
assert.ok(!M.powerHint(), 'one console still reporting: no question');
M.set([{ id: 'a', updated: q }, { id: 'b', updated: q2, waiting: 'Pick one' }], { ok: true, at: t });
assert.ok(!M.powerHint(), 'a project waiting on you: quiet because of you, so no usage question');
passed += 3;

// Open chat: claude.ai links go to the Claude desktop app's claude:// form
assert.strictEqual(M.appLink('https://claude.ai/chat/1b2c'), 'claude://claude.ai/chat/1b2c');
assert.strictEqual(M.appLink('https://claude.ai/project/9f'), 'claude://claude.ai/project/9f');
passed++;

// a click on a "waiting" alert opens that chat: in the Claude app when Windows says it answers claude:// links,
// in the browser when it does not; a click on any other alert just shows Fleet
(async () => {
  { // a project that goes quiet is asked once for a fresh status (in the Drive folder here), never one waiting on you
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-drive-')), S = M.settings(), keep = { repo: S.repo, driveFolder: S.driveFolder };
    S.repo = ''; S.driveFolder = dir; S.autoCheck = true;
    const now = Date.now(), ago = m => new Date(now - m * 60000).toISOString();
    M.set([{ id: 'quiet', name: 'Q', updated: ago(60) }, { id: 'busy', name: 'B', updated: ago(2) }, { id: 'asks', name: 'A', updated: ago(60), waiting: 'Pick one' }, { id: 'fin', name: 'F', updated: ago(60), done: true }], { ok: true, at: now });
    await M.autoCheckIn();
    const f = path.join(dir, 'quiet.reply.json');
    assert.ok(fs.existsSync(f) && /Fleet check-in/.test(JSON.parse(fs.readFileSync(f, 'utf8')).text), 'a quiet project gets a check-in in its reply file');
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['quiet.reply.json'], 'only the quiet one: not the busy, the waiting or the finished');
    await M.autoCheckIn();
    assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).messages.length, 1, 'asked once per quiet spell, not on every poll');
    assert.ok(M.replies().quiet.some(r => r.ping && r.auto), 'the bridge is told Fleet asked');
    S.autoCheck = false; M.set([{ id: 'quiet2', name: 'Q2', updated: ago(60) }], { ok: true, at: now }); await M.autoCheckIn();
    assert.ok(!fs.existsSync(path.join(dir, 'quiet2.reply.json')), 'with the option off, Fleet asks nobody by itself');
    S.repo = keep.repo; S.driveFolder = keep.driveFolder; S.autoCheck = true; fs.rmSync(dir, { recursive: true, force: true });
    passed++;
  }
  { // the daily summary: once a day, after the set time, with what finished, what waits and what is at work
    const S = M.settings(); S.summaryOn = true; S.summaryAt = '17:00'; S.notifications = true;
    const base = new Date(t + 3 * 864e5); base.setHours(16, 50, 0, 0); t = base.getTime();
    const at = m => new Date(t - m * 60000).toISOString();
    M.set([{ id: 'a', name: 'Alpha', updated: at(30), done: true }, { id: 'b', name: 'Bravo', updated: at(5), waiting: 'Pick one' }, { id: 'c', name: 'Charlie', updated: at(2), step: 'x' }], { ok: true, at: t });
    assert.strictEqual(M.maybeSummary(t), null, 'not before the set time');
    t += 15 * 60000;
    const n0 = notes.length, sm = M.maybeSummary(t);
    assert.ok(sm && /1 finished: Alpha/.test(sm.text) && /1 waiting on you: Bravo/.test(sm.text) && /1 still at work: Charlie/.test(sm.text), 'the summary says what finished, waits and works (' + (sm && sm.text) + ')');
    assert.strictEqual(notes.slice(n0).filter(n => n.title === 'Fleet: your day').length, 1, 'it goes out as one notification');
    assert.strictEqual(M.maybeSummary(t + 60000), null, 'once a day');
    S.summaryOn = false; t += 864e5; assert.strictEqual(M.maybeSummary(t), null, 'off means off');
    S.summaryOn = true;
    passed++;
  }
  { // Fleet Link: a local post is copied up to the status repo for the phone, once per change; a phone reply comes down
    const S = M.settings(), keepRepo = S.repo; S.repo = 'me/status';
    const calls = []; M.setApi(async (where, o = {}) => { calls.push([o.method || 'GET', where, o.body]); return {}; });
    fs.mkdirSync(M.LINK_STATUS, { recursive: true });
    fs.writeFileSync(path.join(M.LINK_STATUS, 'bench.json'), JSON.stringify({ id: 'bench', name: 'Bench', step: 'Cutting', updated: new Date(Date.now()).toISOString() }));
    await M.mirror();
    const put = calls.find(c => c[0] === 'PUT');
    assert.ok(put && put[1] === 'repos/me/status/contents/status/bench.json' && JSON.parse(Buffer.from(put[2].content, 'base64').toString()).step === 'Cutting' && !/_local|_source/.test(Buffer.from(put[2].content, 'base64').toString()), 'a local post is copied to the repo, without Fleet\'s own fields');
    calls.length = 0; await M.mirror();
    assert.strictEqual(calls.filter(c => c[0] === 'PUT').length, 0, 'nothing changed: nothing written');
    fs.writeFileSync(path.join(M.LINK_STATUS, 'bench.json'), JSON.stringify({ id: 'bench', name: 'Bench', step: 'Gluing', updated: new Date(Date.now() + 1000).toISOString() }));
    calls.length = 0; await M.mirror();
    assert.strictEqual(calls.filter(c => c[0] === 'PUT').length, 1, 'a new report is copied again');
    const at = new Date().toISOString();
    assert.ok(M.mergeReplyLocal('bench', { messages: [{ text: 'From the phone', at }] }), 'a phone reply is merged into the local reply file');
    assert.ok(!M.mergeReplyLocal('bench', { messages: [{ text: 'From the phone', at }] }), 'and only once');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(M.LINK_REPLIES, 'bench.json'), 'utf8')).messages.length, 1, 'one message on file');
    S.repo = keepRepo; passed++;
  }
  { // GitHub only when something needs it: every 5 min when all work posts through Fleet Link, every poll otherwise
    const now = Date.now(), ago = m => new Date(now - m * 60000).toISOString(), S = M.settings();
    M.setLastGh(now - 60000);
    M.set([{ id: 'a', name: 'A', updated: ago(1), _local: '/x/a.json' }, { id: 'b', name: 'B', updated: ago(300), step: 'old' }], { ok: true, at: now });
    assert.strictEqual(M.ghDue(now), false, 'all current work on Fleet Link: no GitHub this poll');
    assert.strictEqual(M.ghDue(now + 5 * 60000), true, 'but still every 5 minutes');
    M.set([{ id: 'a', name: 'A', updated: ago(1), _local: '/x/a.json' }, { id: 'c', name: 'C', updated: ago(3) }], { ok: true, at: now });
    assert.strictEqual(M.ghDue(now), true, 'a session posting through GitHub: every poll');
    S.phoneCopy = true; M.set([{ id: 'a', name: 'A', updated: ago(1), _local: '/x/a.json', waiting: 'Pick one' }], { ok: true, at: now });
    assert.strictEqual(M.ghDue(now), true, 'a Fleet Link project waiting on you: watch for a phone answer');
    S.phoneCopy = false; assert.strictEqual(M.ghDue(now), false, 'with the phone copy off, not even then');
    S.phoneCopy = true; passed++;
  }
  { // answer from the lock screen: the push carries the choices, a tap on the reply topic answers the question
    const S = M.settings(), keep = { pushTopic: S.pushTopic, repo: S.repo, driveFolder: S.driveFolder };
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fleet-ans-'));
    S.pushTopic = 'fleet-test-topic'; S.repo = ''; S.driveFolder = dir; S.pushAnswer = true;
    const q = { id: 'ans', name: 'Ans', updated: new Date().toISOString(), waiting: 'Which finish?', decision: { q: 'Which finish?', options: [{ key: 'A', label: 'Matte' }, { key: 'B', label: 'Gloss' }] } };
    M.set([q], { ok: true, at: Date.now() });
    pushes.length = 0; await M.pushToPhone(q);
    const acts = pushes[0] && pushes[0].headers.Actions;
    assert.ok(acts && /http, "A: Matte", https:\/\/ntfy\.sh\/fleet-test-topic-answer, method=POST, body=ans\|A\|[0-9a-f]{10}, clear=true/.test(acts) && /"B: Gloss"/.test(acts), 'the phone notification carries the choices as buttons (' + acts + ')');
    const h = M.qHash(q);
    global.__answers = [{ id: 'x1', event: 'message', message: 'ans|B|' + h }, { id: 'x2', event: 'message', message: 'ans|A|0000000000' }];
    const n = await M.pollAnswers();
    assert.strictEqual(n, 1, 'one tap answered; a tap on an old question is ignored');
    assert.ok(M.replies().ans.some(r => r.choice === 'B'), 'the tap is the same as choosing B on the bridge');
    assert.ok(/B: Gloss/.test(fs.readFileSync(path.join(dir, 'ans.reply.json'), 'utf8')), 'and it reaches the Claude (Drive reply here)');
    global.__answers = [{ id: 'x3', event: 'message', message: 'ans|B|' + h }];
    assert.strictEqual(await M.pollAnswers(), 0, 'a second tap on the same question does not answer twice');
    S.pushAnswer = false; pushes.length = 0; await M.pushToPhone(q);
    assert.ok(!pushes[0].headers.Actions, 'with the option off, no buttons');
    Object.assign(S, keep); S.pushAnswer = true; global.__answers = [];
    passed++;
  }
  { // the andon light: one state for the fleet, sent to the light's address when it changes
    const S = M.settings(), now = Date.now(), ago = m => new Date(now - m * 60000).toISOString();
    S.lightUrl = 'https://andon.example/set?state={state}';
    const calls = []; const keepFetch = electron.net.fetch;
    electron.net.fetch = async (url, o) => { if (/andon\.example/.test(url)) { calls.push(url); return { ok: true }; } return keepFetch(url, o); };
    M.set([{ id: 'w', name: 'W', updated: ago(1), step: 'x' }], { ok: true, at: now }); M.updateLight();
    M.set([{ id: 'w', name: 'W', updated: ago(1), waiting: 'Pick' }], { ok: true, at: now }); M.updateLight(); M.updateLight();
    M.set([{ id: 'w', name: 'W', updated: ago(90), step: 'x' }], { ok: true, at: now }); M.updateLight();
    M.set([{ id: 'w', name: 'W', updated: ago(1), done: true }], { ok: true, at: now }); M.updateLight();
    await new Promise(r => setTimeout(r, 50));
    assert.deepStrictEqual(calls.map(u => u.split('=').pop()), ['green', 'red', 'yellow', 'off'], 'green at work, red when it needs you, yellow when quiet, off when done; sent once per change (' + calls.join(' ') + ')');
    M.set([{ id: 'r', name: 'R', updated: ago(1), live: '1.0', step: 'x' }], { ok: true, at: now }); M.fleetLight(now);
    M.set([{ id: 'r', name: 'R', updated: ago(0), live: '1.1', step: 'x' }], { ok: true, at: now });
    assert.strictEqual(M.fleetLight(now), 'blue', 'a release going live turns it blue for a minute');
    assert.strictEqual(M.fleetLight(now + 61000), 'green', 'then back to green');
    electron.net.fetch = keepFetch; S.lightUrl = ''; passed++;
  }
  { // New mission: on the bridge at once, the task with /fleet on the clipboard, the right Claude opened
    const mine = [], keepOpen = electron.shell.openExternal; electron.shell.openExternal = async u => { mine.push(u); };
    const r = global.__ipc['new-mission']({ senderFrame: { url: 'file:///C:/fleet/renderer/index.html' } }, { name: 'Bed Configurator!', task: 'Build page one', where: 'chat' });
    electron.shell.openExternal = keepOpen; const opened2 = mine;
    const f = path.join(M.LINK_STATUS, 'bed-configurator.json');
    assert.ok(r.ok && r.id === 'bed-configurator' && fs.existsSync(f) && JSON.parse(fs.readFileSync(f, 'utf8')).step.startsWith('Starting'), 'a new mission is on the bridge before its Claude starts');
    assert.ok(/^https:\/\/claude\.ai\/new\?q=Build%20page%20one/.test(opened2[0]) && /%2Ffleet/.test(opened2[0]) && /bed-configurator/.test(decodeURIComponent(opened2[0])), 'a chat mission opens a new chat with the task and /fleet filled in');
    assert.ok(!(await global.__ipc['new-mission']({ senderFrame: { url: 'file:///C:/fleet/renderer/index.html' } }, { name: '', task: 'x' })).ok, 'a mission needs a name');
    fs.unlinkSync(f); passed++;
  }
  const plat = Object.getOwnPropertyDescriptor(process, 'platform'); Object.defineProperty(process, 'platform', { value: 'win32' });
  const chat = 'https://claude.ai/code/session_abc';
  protoApp = 'Claude'; t += 11 * 60000;
  M.set([{ id: 'n1', name: 'N', updated: new Date(t).toISOString(), waiting: 'Look at this', chat }], { ok: true, at: t }); M.sendStatus();
  notes[notes.length - 1].fire('click'); await waitOpen();
  assert.strictEqual(opened.pop(), 'claude://claude.ai/code/session_abc', 'Claude app found: the alert opens the chat there');
  protoApp = ''; t += 11 * 60000;
  M.set([{ id: 'n2', name: 'N2', updated: new Date(t).toISOString(), waiting: 'And this', chat }], { ok: true, at: t }); M.sendStatus();
  notes[notes.length - 1].fire('click'); await waitOpen();
  assert.strictEqual(opened.pop(), chat, 'no Claude app: the alert opens the chat in the browser');
  Object.defineProperty(process, 'platform', plat);
  passed++;
  console.log('alerts: ' + passed + ' steps passed');
  fs.rmSync(userData, { recursive: true, force: true });
  process.exit(0);
})();
