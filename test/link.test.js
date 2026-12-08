// Fleet Link end to end: the real fleet-link connector (stdio MCP) and the real Fleet app sharing one local folder.
// Run: electron test/link.test.js --no-sandbox
const { app, BrowserWindow } = require('electron'); const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');
const LINK = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-link-')); process.env.FLEET_LINK_DIR = LINK;
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-ud-')); app.setPath('userData', ud);
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ repo: '', driveFolder: '/nonexistent', checkUpdates: false, autoCheck: false, startWithWindows: false, pollSeconds: 60, motion: false }));
let passed = 0, failed = 0; const log = () => {}; const check = (ok, what) => { if (ok) passed++; else { failed++; console.log('FAIL: ' + what); } };
require(path.join(__dirname, '..', 'main.js'));
// a tiny MCP client for the server
const srv = cp.spawn(process.env.FLEET_NODE || 'node', [path.join(__dirname, '..', 'link', 'server', 'server.js')], { env: { ...process.env, FLEET_LINK_DIR: LINK } });
let buf = '', nid = 0; const waiters = {};
srv.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); const m = JSON.parse(line); if (waiters[m.id]) { waiters[m.id](m); delete waiters[m.id]; } } });
const rpc = (method, params) => new Promise(r => { const id = ++nid; waiters[id] = r; srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const call = async (name, args) => { const m = await rpc('tools/call', { name, arguments: args }); return (m.result && m.result.content[0].text) || JSON.stringify(m); };
app.whenReady().then(async () => {
  try {
    await new Promise(r => setTimeout(r, 2500));
    const w = BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL()));
    const js = c => w.webContents.executeJavaScript(c);
    const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await new Promise(r => setTimeout(r, 40)); } return -1; };
    const card = () => js(`(document.querySelector('[data-id="demo"]')||{}).textContent||''`);
    check((await rpc('tools/list', {})).result.tools.map(t => t.name).join() === 'fleet_post,fleet_replies,fleet_wait,fleet_list', 'the connector offers its four tools');
    check(/^Posted demo: Building, 30%\. No new messages/.test(await call('fleet_post', { status: { id: 'demo', name: 'Demo project', kind: 'code', step: 'Building', pct: 30 } })), 'a first post is accepted');
    let ms = await until(async () => /Building/.test(await card()));
    check(ms >= 0 && ms < 1500, 'a post shows on the bridge at once (' + ms + ' ms)');
    await call('fleet_post', { status: { id: 'demo', step: 'Testing', pct: 60 } });
    ms = await until(async () => { const c = await card(); return /Testing/.test(c) && /Demo project/i.test(c); });
    check(ms >= 0 && ms < 1500, 'a partial post merges into the last one (' + ms + ' ms)');
    await call('fleet_post', { status: { id: 'demo', waiting: 'Pick a finish', decision: { q: 'Finish?', options: [{ key: 'A', label: 'Matte' }, { key: 'B', label: 'Gloss' }] } } });
    check(await until(() => js(`!!document.querySelector('[data-id="demo"].wait [data-opt="B"]')`)) >= 0, 'a question and its choices show on the console');
    const waitP = call('fleet_wait', { id: 'demo', seconds: 20 });
    await new Promise(r => setTimeout(r, 500));
    check(JSON.parse(fs.readFileSync(path.join(LINK, 'status', 'demo.json'), 'utf8')).listening === true, 'while it waits, the status says it is listening');
    const tap = Date.now(); await js(`document.querySelector('[data-id="demo"] [data-opt="B"]').click()`);
    const ans = await waitP, took = Date.now() - tap;
    check(/1\. \[.*\] B: Gloss \(choice B\)/.test(ans) && took < 6500, 'fleet_wait hands over the tap as soon as the 5 s undo is up (' + took + ' ms)');
    check(await until(async () => /Claude has your choice: B/.test(await js(`(document.querySelector('[data-id="demo"] .dsent')||{}).textContent||''`))) >= 0, 'Fleet shows that Claude has the choice');
    await call('fleet_post', { status: { id: 'demo', waiting: '', step: 'Gloss coat', pct: 80 } });
    check(!JSON.parse(fs.readFileSync(path.join(LINK, 'status', 'demo.json'), 'utf8')).decision, 'clearing the question clears its choices');
    await js(`location.hash='demo/reply'`); await new Promise(r => setTimeout(r, 300));
    await js(`document.getElementById('rtxt').value='Also send photos';document.getElementById('rtxt').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-send]').click()`);
    await new Promise(r => setTimeout(r, 500));
    check(/^Sent/.test(await js(`document.querySelector('.rmsg').textContent`)), 'a typed reply is saved locally even with no GitHub or Drive');
    check(/1\. \[.*\] Also send photos/.test(await call('fleet_replies', { id: 'demo' })), 'fleet_replies hands over a typed reply');
    check(/No new messages/.test(await call('fleet_replies', { id: 'demo' })), 'and only once');
    await js(`window.fleet.checkIn(['demo'])`);
    check(/Fleet check-in.*a status request/.test(await call('fleet_post', { status: { id: 'demo', step: 'Gloss coat' } })), 'a check-in comes back with the next post, marked as a status request');
    { const r = cp.spawnSync(process.env.FLEET_NODE || 'node', ['-e', "const {HANDLERS}=require(process.argv[1]);try{HANDLERS.fleet_post({status:{id:'a',name:'b'}});console.log('posted')}catch(e){console.log(e.message)}", path.join(__dirname, '..', 'link', 'server', 'server.js')], { env: { ...process.env, FLEET_LINK_DIR: path.join(os.tmpdir(), 'no-fleet-here-' + process.pid) }, encoding: 'utf8' });
      check(/^Fleet is not on this computer/.test(r.stdout), 'with no Fleet on the computer (a cloud session), a post is refused instead of lost (' + r.stdout.trim().slice(0, 60) + ')'); }
    check(/demo: Demo project \| Gloss coat \| at work/.test(await call('fleet_list', {})), 'fleet_list shows the project');
    check(/^id must be/.test(await call('fleet_post', { status: { id: 'Bad Id', name: 'x' } })), 'a bad id is refused');
    check(/^name is required/.test(await call('fleet_post', { status: { id: 'nameless' } })), 'a first post needs a name');
    check(/keep it under/.test(await call('fleet_post', { status: { id: 'demo', log: 'x'.repeat(40000) } })), 'an oversized status is refused');
    await call('fleet_post', { status: { id: 'demo', live: '1.0' } }); await call('fleet_post', { status: { id: 'demo', live: null } });
    check(!('live' in JSON.parse(fs.readFileSync(path.join(LINK, 'status', 'demo.json'), 'utf8'))), 'null removes a field');
    await call('fleet_post', { status: { id: 'demo', done: true, pct: 100, step: 'Done' } });
    check(await until(() => js(`!!document.querySelector('[data-id="demo"].fin')`)) >= 0, 'done shows as finished');
  } catch (e) { failed++; console.log('FAIL: ' + e.stack); }
  console.log('link: ' + passed + ' passed, ' + failed + ' failed');
  srv.kill(); app.exit(failed ? 1 : 0);

});
