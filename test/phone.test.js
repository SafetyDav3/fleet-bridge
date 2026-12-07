// The phone app (docs/), run for real in Electron at a phone's size against a GitHub kept in memory (phone-stub.js):
// first-run setup, the token stored encrypted, the waiting decision answered with one tap (and Undo), a typed reply,
// hostile status files, a refused sign-in, and that it remembers you after a reload.
// Run: npx electron test/phone.test.js   (on Linux as root add --no-sandbox; with no screen, wrap in xvfb-run)
const { app, BrowserWindow, session } = require('electron');
const path = require('path');
let failures = 0, passes = 0;
const check = (ok, what) => { if (ok) passes++; else { failures++; console.error('FAIL: ' + what); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run() {
  const w = new BrowserWindow({ show: false, width: 390, height: 844, webPreferences: { preload: path.join(__dirname, 'phone-stub.js'), contextIsolation: false, sandbox: false, partition: 'phone-test-' + process.pid } });
  const errors = [];
  w.webContents.on('console-message', (e, ...a) => { const lvl = e.level ?? a[0], msg = e.message ?? a[1]; if (lvl === 'error' || lvl === 3) errors.push(msg); });
  const js = c => w.webContents.executeJavaScript(c);
  await w.loadFile(path.join(__dirname, '..', 'docs', 'index.html')); await wait(400);
  check(await js(`!!document.getElementById('repo') && !!document.getElementById('tok')`), 'first run asks for the status repo and a token');
  // a wrong token is refused and nothing is stored
  await js(`document.getElementById('repo').value = 'me/status'; document.getElementById('tok').value = 'github_pat_${'y'.repeat(30)}'; document.querySelector('[data-save]').click()`); await wait(400);
  check(/refused/.test(await js(`document.getElementById('setMsg').textContent`)), 'a wrong token is refused (' + (await js(`document.getElementById('setMsg').textContent`)) + ')');
  // the right one is checked, stored encrypted, and the fleet shows
  await js(`document.getElementById('tok').value = window.__gh.TOKEN; document.querySelector('[data-save]').click()`); await wait(900);
  const tok = await js(`new Promise(r => { const q = indexedDB.open('fleet-phone'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tok'); g.onsuccess = () => r(g.result); }; })`);
  check(tok && tok.ct && !JSON.stringify(tok).includes('github_pat_'), 'the token is stored encrypted, never as plain text');
  check((await js(`document.querySelectorAll('.card.w').length`)) === 2, 'two projects wait on you (the decision and the hostile one)');
  check((await js(`document.querySelectorAll('.card.w [data-opt]').length`)) === 5 && (await js(`document.querySelector('.opt.rec b').textContent`)) === 'A', 'their options show, A recommended');
  check(/Bench designer/.test(await js(`document.querySelector('.list').textContent`)) && /No report for a while/.test(await js(`document.querySelector('.list').textContent`)), 'working projects list, the quiet one marked');
  check(!(await js('window.__x')), 'nothing in a status file runs as code');
  // one tap, Undo, then one tap that goes
  await js(`[...document.querySelectorAll('[data-dec="pick"] [data-opt]')].find(b => b.dataset.opt === 'B').click()`); await wait(150);
  check(await js(`!!document.querySelector('.pend [data-undo]')`), 'a tap starts the five-second undo');
  await js(`document.querySelector('.pend [data-undo]').click()`); await wait(5400);
  check(!(await js(`!!window.__gh.store['replies/pick.json']`)), 'Undo: nothing was written');
  await js(`[...document.querySelectorAll('[data-dec="pick"] [data-opt]')].find(b => b.dataset.opt === 'A').click()`); await wait(5900);
  const rec = await js(`JSON.parse(window.__gh.store['replies/pick.json'].text)`);
  check(rec.text === 'A: Slider' && rec.messages[0].choice === 'A' && rec.from === 'Fleet phone', 'after five seconds the choice is written: ' + rec.text);
  check(await js(`!!document.querySelector('[data-dec="pick"] .opt.picked')`), 'the chosen option shows as picked');
  // a typed reply from the project screen
  await js(`location.hash = 'bench'`); await wait(300);
  check(/Testing the share link/.test(await js(`document.getElementById('main').textContent`)) && (await js(`document.querySelectorAll('.stg li').length`)) === 2, 'the project screen shows the step and stages');
  await js(`const t = document.getElementById('rtxt'); t.value = 'Ship it after lunch'; t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-send]').click()`); await wait(700);
  check(JSON.parse(await js(`window.__gh.store['replies/bench.json'].text`)).text === 'Ship it after lunch', 'a typed reply is written');
  // after a reload it still knows you; a refused sign-in says so plainly
  await w.webContents.reload(); await wait(900);
  check((await js(`document.querySelectorAll('.card.w').length`)) >= 1 || /Testing/.test(await js(`document.body.textContent`)), 'after a reload the token is read back and the fleet shows');
  await js(`window.__gh.refuse = true; document.getElementById('refresh').click()`); await wait(600);
  check(/refused the sign-in/.test(await js(`document.getElementById('main').textContent`)), 'a refused sign-in is said plainly');
  check(await js(`!!document.querySelector('[data-retry]')`), 'with a Try again button');
  check(errors.length === 0, 'no errors in the page: ' + errors.join(' | '));
  await session.fromPartition('phone-test-' + process.pid).clearStorageData();
}
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(run).then(() => { console.log(`phone: ${passes} passed, ${failures} failed`); app.exit(failures ? 1 : 0); }, e => { console.error(e); app.exit(1); });
