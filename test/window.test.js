// The Fleet window, run for real in Electron with hostile status files and a stand-in for the app's bridge.
// Checks: nothing in a status file runs as code; an unchanged update keeps the page's nodes and focus;
// long text leaves the countdown on screen; every alert sound is audible; the Options page loads cleanly.
// Run: npx electron test/window.test.js   (on Linux as root, add --no-sandbox; with no screen, wrap in xvfb-run)
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const R = path.join(__dirname, '..', 'renderer');
let failures = 0, passes = 0;
const check = (ok, what) => { if (ok) { passes++; if (process.env.SHOW && what.includes(process.env.SHOW)) console.log('ok: ' + what); } else { failures++; console.error('FAIL: ' + what); } };

const now = Date.now(), iso = m => new Date(now - m * 60000).toISOString();
const projects = [
  { id: 'xss', name: '<img src=x onerror="window.__x=1">Evil', step: '<script>window.__x=2</script>', waiting: '"><svg onload=window.__x=3>', updated: iso(1), pct: 40,
    workers: [{ name: '<b onmouseover=window.__x=5>w</b>', state: 'active' }], stages: [{ name: '<i>s</i>', state: 'now' }], log: '<img src=x onerror=window.__x=4>', chat: 'javascript:alert(1)' },
  { id: 'long', name: 'A project with a very long name that keeps going', step: 'Supercalifragilisticexpialidocious'.repeat(4), building: 'v9', updated: iso(2), pct: 63,
    eta: new Date(now + 3.6e6).toISOString(), waiting: 'Approve this '.repeat(40), chat: 'https://claude.ai/code/session_test' },
  { id: 'stale', name: 'Stale one', step: 'Quiet', updated: iso(60), pct: 20 },
  { id: 'weird', name: 'Weird values', pct: 'abc', stages: 'nope', workers: null, eta: 'tomorrow', updated: 'garbage' },
];
const payload = { projects, feed: { ok: true, at: now }, settings: { staleMinutes: 45, downMinutes: 120, fadeMinutes: 20, view: 'consoles', theme: 'bridge', motion: true },
  dismissed: {}, acked: {}, snoozed: {}, history: { long: [{ at: iso(5), step: 'a', pct: 50 }, { at: iso(2), step: 'b', pct: 63 }] }, update: null, build: { version: 'test', build: '0' } };

async function run() {
  const w = new BrowserWindow({ show: false, width: 1280, height: 860,
    webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: false, sandbox: false } });
  const errors = [];
  w.webContents.on('console-message', (e, ...a) => { const lvl = e.level ?? a[0], msg = e.message ?? a[1]; if (process.env.DEBUG) console.log('[page]', lvl, msg); if (lvl === 'error' || lvl === 3) errors.push(msg); });
  await w.loadFile(path.join(R, 'index.html'));
  const js = c => w.webContents.executeJavaScript(c);
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 800));

  check(!(await js('window.__x')), 'status text must never run as code');
  check((await js('document.querySelectorAll(".con").length')) === 4, 'four consoles drawn');
  check((await js('document.querySelectorAll("#alert [data-reply]").length')) === 2, 'every waiting alert has a Reply button');
  check(!(await js('[...document.querySelectorAll("#tools button")].some(b => /tray/i.test(b.textContent))')) && (await js('[...document.querySelectorAll("#tools button")].some(b => /full screen/i.test(b.textContent))')), 'no Hide to tray button; a Full screen button');
  check(!(await js('document.querySelector("[data-theme-set]")')), 'themes are in Options, not the toolbar');

  // past its ETA: says Late and why, instead of counting up; finished: Complete, no clock
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [
    { id: 'late', name: 'Late one', step: 'x', updated: iso(150), eta: iso(130), pct: 50 },
    { id: 'fin', name: 'Finished', step: 'Done', updated: iso(10), eta: iso(30), pct: 100, done: true }] })})`); await new Promise(r => setTimeout(r, 1200));
  const lateTxt = await js(`[document.querySelector('.con[data-id="late"] .eta').textContent, document.querySelector('.con[data-id="late"] .etasub').textContent, document.querySelector('.con[data-id="fin"] .eta').textContent]`);
  check(/^Late 2 h 1\d$/.test(lateTxt[0]) && /no report since/.test(lateTxt[1]) && lateTxt[2] === 'Complete', 'a late ETA reads Late and why; a finished one reads Complete (' + lateTxt.join(' | ') + ')');
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 500));

  // two decks: Claude Code sessions on top, chats below; one deck only when there is nothing to split
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [
    { id: 'cc', name: 'Code one', updated: iso(1), chat: 'https://claude.ai/code/session_x' },
    { id: 'ch', name: 'Chat one', updated: iso(1), chat: 'https://claude.ai/chat/abc' },
    { id: 'cw', name: 'Cowork one', updated: iso(1), kind: 'chat' }] })})`); await new Promise(r => setTimeout(r, 200));
  const decks = await js(`[[...document.querySelectorAll('#grid > [data-id]')].map(e => e.dataset.id).join(','), [...document.querySelectorAll('#grid2 > [data-id]')].map(e => e.dataset.id).join(','), document.getElementById('deck1').classList.contains('on')]`);
  check(decks[0] === 'cc' && decks[1] === 'ch,cw' && decks[2], 'Claude Code on the top deck, chats below (' + decks.join(' | ') + ')');
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));

  // the project screen: Reply opens it at the Reply tab; a typed message survives a status update; Send hands it over
  await js(`document.querySelector('.con[data-id="long"] [data-reply]').click()`); await new Promise(r => setTimeout(r, 200));
  check((await js('location.hash')) === '#long/reply' && (await js('!!document.getElementById("rtxt")')), 'Reply on a card opens the project screen at Reply (' + (await js('location.hash')) + ')');
  check((await js('getComputedStyle(document.getElementById("decks")).display')) === 'none', 'the project screen replaces the decks');
  await js(`const t = document.getElementById('rtxt'); t.focus(); t.value = 'Go with option B'; t.dispatchEvent(new Event('input', { bubbles: true }))`);
  await js(`window.__push(${JSON.stringify({ ...payload, projects: projects.map(p => p.id === 'long' ? { ...p, step: 'moved on' } : p) })})`); await new Promise(r => setTimeout(r, 200));
  check((await js('document.getElementById("rtxt").value')) === 'Go with option B' && (await js('document.activeElement && document.activeElement.id')) === 'rtxt', 'a message being typed survives a status update');
  await js(`document.querySelector('[data-send]').click()`); await new Promise(r => setTimeout(r, 200));
  const sentR = await js('window.__sent');
  check(sentR && sentR[0] === 'long' && sentR[1] === 'Go with option B' && (await js('document.getElementById("rtxt").value')) === '', 'Send hands the message to Fleet and clears the box');
  await js(`document.querySelector('[data-tab="log"]').click()`); await new Promise(r => setTimeout(r, 150));
  check((await js('location.hash')) === '#long/log' && (await js('!!document.querySelector("#pane .hist, #pane .plog")')), 'the Log tab opens');
  // Mark complete: work that finished without its Claude saying so shows as done here, until the next report
  await js(`document.querySelector('[data-tab="alerts"]').click()`); await new Promise(r => setTimeout(r, 150));
  await js(`document.querySelector('[data-pmark]').click()`); await new Promise(r => setTimeout(r, 150));
  check((await js('JSON.stringify(window.__marked)')).includes('long') && (await js('!!document.querySelector("[data-punmark]")')), 'Mark complete marks it done on this PC');
  await js(`document.querySelector('[data-punmark]').click()`); await new Promise(r => setTimeout(r, 150));
  await js(`document.querySelector('[data-tab="status"]').click()`); await new Promise(r => setTimeout(r, 150));
  check((await js('document.querySelectorAll("#grid .con").length')) === 1 && (await js('location.hash')) === '#long', 'the Status tab shows the console');
  await js(`document.getElementById('backBtn').click()`); await new Promise(r => setTimeout(r, 150));
  await js(`document.querySelector('.con[data-id="stale"] .main').click()`); await new Promise(r => setTimeout(r, 150));
  check((await js('location.hash')) === '#stale', 'clicking a card opens its screen');
  await js(`document.getElementById('backBtn').click()`); await new Promise(r => setTimeout(r, 150));
  await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, theme: 'cockpit' } })})`); await new Promise(r => setTimeout(r, 200));
  check((await js('document.documentElement.dataset.theme')) === 'cockpit' && (await js('document.getElementById("ttl").textContent')) === 'Fleet // Cockpit', 'the Cockpit theme applies');
  { // each theme speaks its own words: no warp core or stardate outside the bridge
    const words = async () => js(`[...document.querySelectorAll('#tools .btn,.tbar .chip,#sdt,#backBtn')].map(e=>e.textContent).join('|')`);
    for (const th of ['cockpit', 'mission', 'andon', 'minimal']) {
      await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, theme: 'THEME' } })})`.replace('THEME', th)); await new Promise(r => setTimeout(r, 120)); await js('void 0');
      await new Promise(r => setTimeout(r, 1100));
      const w = await words();
      check(!/warp|stardate/i.test(w), th + ' has no bridge words (' + w.slice(0, 120) + ')');
    }
    await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 1100));
    check(/Warp core/.test(await words()) && /Stardate/.test(await words()), 'the bridge keeps its warp core and stardate');
  }
  { // 2.10.0: pins, Not answering, notes a Claude never read, Today, search
    const P = (extra) => js(`window.__push(${JSON.stringify({ ...payload, ...extra })})`).then(() => new Promise(r => setTimeout(r, 250)));
    await P({});
    await js(`document.querySelector('[data-id="stale"] [data-pin]').click()`);
    check(JSON.stringify(await js('window.__pinned')) === '["stale",true]', 'the star pins a console');
    await P({ pinned: { stale: true } });
    const order = await js(`[...document.querySelectorAll('#grid2 > .con')].map(c => c.dataset.id).join(',')`);
    const waits = await js(`[...document.querySelectorAll('#grid2 > .con.wait')].length`);
    check(order.split(',')[waits] === 'stale' && await js(`document.querySelector('[data-id="stale"] [data-pin]').getAttribute('aria-pressed')`) === 'true', 'a pinned console sits right under the ones waiting on you (' + order + ')');
    await P({ replies: { stale: [{ text: 'Fleet check-in', at: iso(10), ping: true }] } });
    check(/NO ANSWER/.test(await js(`document.querySelector('[data-id="stale"] [data-d="link"]').textContent`)) && /1 not answering/.test(await js(`document.getElementById('cnt').textContent`)), 'asked 10 min ago with no report since: Not answering, on the console and in the count');
    await P({ replies: { long: [{ text: 'Please also check phones', at: iso(30) }] } });
    check(/has not been read/.test(await js(`(document.querySelector('[data-id="long"] .nr')||{}).textContent||''`)) && await js(`document.querySelector('[data-id="long"] .nr [data-wake]').dataset.wake`) === '/fleet', 'a Claude that posts but never reads its notes is flagged, with /fleet ready to paste');
    await P({ projects: projects.map(p => p.id === 'long' ? { ...p, reply_seen: iso(29) } : p), replies: { long: [{ text: 'Please also check phones', at: iso(30) }] } });
    check(!(await js(`!!document.querySelector('[data-id="long"] .nr')`)), 'once it has read the note, the flag goes');
    // Today
    // times spread over today so far, local time (CI runs in UTC, often just after midnight)
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); const T = f => new Date(d0.getTime() + f * (Date.now() - d0.getTime())).toISOString();
    const H = { long: [{ at: T(.2), step: 'Building', pct: 40, waiting: '', live: '1.2' }, { at: T(.5), step: 'Testing', pct: 60, waiting: 'Approve?', live: '1.2' }, { at: T(.8), step: 'Released', pct: 100, waiting: '', live: '1.3', done: true }] };
    await P({ history: H, replies: { long: [{ text: 'Yes, ship it', at: T(.65) }] }, summary: { at: T(.9), text: 's' } });
    await js(`document.querySelector('[data-view=today]').click()`); await new Promise(r => setTimeout(r, 300));
    const tl = await js(`[...document.querySelectorAll('.tlog li')].map(l => l.innerText.replace(/\\s+/g, ' ')).join(' || ')`);
    check(/Finished/.test(tl) && /Live: 1\.3/.test(tl) && /Asked you: Approve\?/.test(tl) && /You: Yes, ship it/.test(tl) && /Building/.test(tl), 'Today lists reports, finishes, releases, questions and your answers (' + tl.slice(0, 200) + ')');
    check(!(await js(`document.getElementById('doneBar').textContent`)), 'Today has no Show completed button');
    check(/Daily summary sent at/.test(await js(`document.querySelector('.tlast').textContent`)), 'Today shows when the daily summary went out');
    await js(`document.querySelector('.tlog li').click()`); await new Promise(r => setTimeout(r, 200));
    check((await js('location.hash')).startsWith('#long'), 'a line in Today opens that project');
    await js(`document.getElementById('backBtn').click()`); await js(`document.querySelector('[data-view=consoles]').click()`); await new Promise(r => setTimeout(r, 200));
    // search: only offered once there are six or more projects
    check(await js(`document.getElementById('q').hidden`), 'four projects: no search box');
    const many = [...projects, ...[1, 2, 3].map(i => ({ id: 'more' + i, name: 'Extra ' + i, step: 'Working', updated: iso(1), pct: 10 }))];
    await P({ projects: many });
    check(!(await js(`document.getElementById('q').hidden`)), 'seven projects: the search box shows');
    await js(`const q=document.getElementById('q');q.value='extra 2';q.dispatchEvent(new Event('input'))`); await new Promise(r => setTimeout(r, 200));
    check(await js(`[...document.querySelectorAll('#decks .con')].map(c=>c.dataset.id).join()`) === 'more2', 'typing filters the consoles');
    await js(`document.getElementById('q').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`); await new Promise(r => setTimeout(r, 200));
    check(await js(`document.querySelectorAll('#decks .con').length`) > 1, 'Esc clears the search');
    await P({});
  }
  { // Fleet's own ETA: from the pace of the reports, when Claude's ETA is missing or out of date (2.17.0)
    const P = (extra) => js(`window.__push(${JSON.stringify({ ...payload, ...extra })})`).then(() => new Promise(r => setTimeout(r, 250)));
    await P({ projects: [...payload.projects, { id: 'pace', name: 'Pace project', kind: 'code', step: 'Sweeping', pct: 60, updated: iso(0), eta: iso(10) }], history: { pace: [{ at: iso(20), step: 'a', pct: 20 }, { at: iso(10), step: 'b', pct: 40 }, { at: iso(0), step: 'c', pct: 60 }] } });
    const pace = await js(`(document.querySelector('[data-id="pace"] .likely')||{}).textContent||''`);
    check(/^Likely .* at its pace \(40% in 20 min\)/.test(pace), 'with its ETA gone by, Fleet works out when it will be done from its pace (' + pace + ')');
    await P({});
  }
  { // closing an alert closes it on its console too; Reply still has the question (2.18.1)
    const P = (extra) => js(`window.__push(${JSON.stringify({ ...payload, ...extra })})`).then(() => new Promise(r => setTimeout(r, 250)));
    await P({ projects: [...payload.projects, { id: 'ask', name: 'Ask project', kind: 'code', step: 'Explode view', pct: 50, updated: iso(0), waiting: 'Slider or button?', decision: { q: 'Explode style?', options: [{ key: 'A', label: 'Slider' }, { key: 'B', label: 'Button' }] } }] });
    const before = await js(`(() => { const c = document.querySelector('.con[data-id="ask"]'); return [!!c.querySelector('.ft.w'), !!c.querySelector('[data-pick], .dec button'), !!document.querySelector('#alert .al[data-id="ask"]')]; })()`);
    await js(`document.querySelector('#alert .al[data-id="ask"] .ax').click()`); await new Promise(r => setTimeout(r, 200));
    const after = await js(`(() => { const c = document.querySelector('.con[data-id="ask"]'); return [!!c.querySelector('.ft.w'), !!c.querySelector('[data-pick], .dec button'), !!document.querySelector('#alert .al[data-id="ask"]'), c.className.includes('wait')]; })()`);
    check(before[0] && before[2] && !after[0] && !after[1] && !after[2] && !after[3], 'closing an alert takes it off its console too, question, buttons and red edge (before: ' + before + '; after: ' + after + ')');
    await P({});
  }
  { // the toolbar and the card buttons follow one standard (2.18.0)
    const ui = await js(`(() => { const tb = [...document.querySelectorAll('#tools button')].filter(b => b.offsetParent), r = tb.map(b => b.getBoundingClientRect());
      const named = tb.every(b => b.textContent.trim().length > 1 && b.title), sized = r.every(x => x.height >= 32 && x.width >= 32), rows = new Set(r.map(x => Math.round(x.top / 8))).size;
      const ca = [...document.querySelectorAll('.con .cact')][0], cb = ca ? [...ca.querySelectorAll('button')].map(b => b.getBoundingClientRect()) : [];
      const apart = cb.every((a, i) => cb.every((b, j) => i === j || a.right <= b.left || b.right <= a.left)), cardOk = cb.length >= 3 && cb.every(x => x.width >= 28 && x.height >= 28);
      return [named, sized, innerWidth < 1100 || rows === 1, cardOk && apart, tb.length, innerWidth]; })()`);
    check(ui[0] && ui[1] && ui[2] && ui[3], 'the toolbar is one row of named, full-size buttons, and every card has the same round buttons, none overlapping (named, size, one row, cards, buttons, width: ' + ui + ')');
  }
  { // Brief me, New mission (2.13.0)
    const br = await js(`window.FleetBrief()`);
    check(/^Captain\. \d+ under way, \d+ waiting on you\./.test(br) && /requests orders:/.test(br), 'Brief me reads out the fleet in the bridge voice (' + br.slice(0, 80) + ')');
    // the voice: a Stop button while it reads, and the sound switch silences it
    const voice = await js(`(() => { const said = [], st = { q: [], speaking: false, speak(u) { this.q.push(u); said.push(u.text); }, cancel() { const q = this.q; this.q = []; for (const u of q) if (u.onerror) u.onerror({}); }, getVoices() { return []; } };
      Object.defineProperty(window, 'speechSynthesis', { value: st, configurable: true }); const b = document.getElementById('briefBtn'), m = document.getElementById('muteBtn'), out = [];
      b.click(); out.push(b.textContent, b.getAttribute('aria-pressed'), said.length > 1);
      b.click(); out.push(b.textContent, st.q.length);
      b.click(); const last = st.q[st.q.length - 1]; last.onend({}); out.push(b.textContent);
      b.click(); m.click(); out.push(b.textContent, st.q.length, m.textContent); const n0 = said.length; b.click(); out.push(b.textContent, said.length === n0); m.click();
      return out; })()`);
    check(voice[0] === 'Stop' && voice[1] === 'true' && voice[2] && voice[3] === 'Status report' && voice[4] === 0 && voice[5] === 'Status report' && voice[6] === 'Status report' && voice[7] === 0 && voice[8] === 'Sound off' && voice[9] === 'Sound is off' && voice[10], 'the status report shows Stop while it reads, Stop and the end both put it back, and Sound off cuts the voice and keeps it quiet (' + voice + ')');
    await new Promise(r => setTimeout(r, 1900));
    check(await js(`document.getElementById('briefBtn').textContent`) === 'Status report' && await js(`document.getElementById('newBtn').textContent`) === 'New mission', 'the bridge names its buttons in its own words');
    await js(`document.getElementById('newBtn').click()`); await new Promise(r => setTimeout(r, 200));
    check(await js(`document.getElementById('mdlg').open`), 'New mission opens its form');
    await js(`document.getElementById('mgo').click()`); await new Promise(r => setTimeout(r, 200));
    check(/name/.test(await js(`document.getElementById('mmsg').textContent`)), 'an empty form says what it needs');
    await js(`document.getElementById('mname').value='Bed configurator';document.getElementById('mtask').value='Build page one';document.querySelector('input[name=mwhere][value=chat]').checked=true;document.getElementById('mgo').click()`); await new Promise(r => setTimeout(r, 200));
    check(JSON.stringify(await js('window.__mission')) === JSON.stringify({ name: 'Bed configurator', task: 'Build page one', where: 'chat' }) && /new chat/.test(await js(`document.getElementById('mmsg').textContent`)), 'Start hands the mission to Fleet and says where it went');
    await js(`document.getElementById('mdlg').close()`);
  }
  { // Inbox: every question in one place, keys to move and choose (2.13.0)
    const P = (extra) => js(`window.__push(${JSON.stringify({ ...payload, ...extra })})`).then(() => new Promise(r => setTimeout(r, 250)));
    const dq = { q: 'Pick', options: [{ key: 'A', label: 'Alpha' }, { key: 'B', label: 'Bravo' }] };
    await P({ projects: projects.map(p => p.id === 'stale' ? { ...p, waiting: 'Pick one', decision: dq, updated: iso(30) } : p) });
    check(/^Inbox \(\d\)$/.test(await js(`document.querySelector('.tbar [data-view=inbox]').textContent`)), 'the Inbox chip counts what waits on you');
    await js(`document.querySelector('[data-view=inbox]').click()`); await new Promise(r => setTimeout(r, 300));
    const items = await js(`[...document.querySelectorAll('.inbox .iq')].map(x=>x.dataset.id).join()`);
    check(items.split(',').length >= 2 && items.split(',')[0] === 'stale', 'the inbox lists every waiting project, oldest first (' + items + ')');
    await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'2',bubbles:true}))`); await new Promise(r => setTimeout(r, 300));
    check(/B/.test(await js(`(document.querySelector('.inbox .iq[data-id="stale"] .dec')||{}).textContent||''`)) && await js(`!!document.querySelector('.inbox .iq[data-id="stale"] [data-undo]')`), 'pressing 2 chooses B on the selected question, with its undo');
    await js(`document.querySelector('.inbox .iq[data-id="stale"] [data-undo]').click()`); await new Promise(r => setTimeout(r, 200));
    await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`); await new Promise(r => setTimeout(r, 200));
    check(await js(`document.querySelectorAll('.inbox .iq')[1].classList.contains('sel')`), 'the arrow keys move the selection');
    await js(`document.querySelector('[data-view=consoles]').click()`); await P({});
  }
  { // ETAs you can trust: Likely time, hail answers, the ETA record, when everything lands (2.13.0)
    const P = (extra) => js(`window.__push(${JSON.stringify({ ...payload, ...extra })})`).then(() => new Promise(r => setTimeout(r, 250)));
    const now = Date.now(), at = m => new Date(now + m * 60000).toISOString();
    const pr = projects.map(p => p.id === 'stale' ? { ...p, updated: iso(1), eta: at(120) } : p);
    const etas = { stale: { factor: 0.5, lo: 0.4, hi: 0.8, n: 6, own: true, given: now - 60000, jobs: [{ key: '1.2', end: now - 864e5, promised: 120 * 60000, took: 60 * 60000, ratio: 0.5 }] } };
    await P({ projects: pr, etas });
    const lk = await js(`(document.querySelector('[data-id="stale"] .likely')||{}).textContent||''`);
    check(/^Likely \d{1,2}:\d\d (AM|PM) · usually done early \(about 50% sooner\)$/.test(lk), 'a card shows when its ETA will likely land (' + lk + ')');
    await P({ projects: pr, etas: { stale: { ...etas.stale, factor: 1, lo: 0.9, hi: 1.1 } } });
    check(/^On track for /.test(await js(`(document.querySelector('[data-id="stale"] .likely')||{}).textContent||''`)), 'when the habit matches the promise: On track');
    // hail: asking, then moved
    const H = { stale: [{ at: iso(30), step: 'x', eta: at(60) }] };
    await P({ projects: projects.map(p => p.id === 'stale' ? { ...p, updated: iso(20), eta: at(60) } : p), history: H, replies: { stale: [{ text: 'Fleet check-in', at: iso(5), ping: true }] } });
    check(/^Asked for a fresh ETA at/.test(await js(`(document.querySelector('[data-id="stale"] .hail')||{}).textContent||''`)), 'after a hail, a card with no answer yet says it is asking');
    await P({ projects: projects.map(p => p.id === 'stale' ? { ...p, updated: iso(1), eta: at(100) } : p), history: H, replies: { stale: [{ text: 'Fleet check-in', at: iso(5), ping: true }] } });
    check(/^ETA moved 40 min later/.test(await js(`(document.querySelector('[data-id="stale"] .hail')||{}).textContent||''`)), 'an answer that moves the ETA says by how much');
    await P({ projects: projects.map(p => p.id === 'stale' ? { ...p, updated: iso(1), eta: at(60) } : p), history: H, replies: { stale: [{ text: 'Fleet check-in', at: iso(5), ping: true }] } });
    check(/^ETA confirmed/.test(await js(`(document.querySelector('[data-id="stale"] .hail')||{}).textContent||''`)), 'an answer with the same ETA confirms it');
    // ETA record on the project's Log tab
    await P({ projects: pr, etas });
    await js(`location.hash='stale/log'`); await new Promise(r => setTimeout(r, 300));
    check(/ETA record/.test(await js(`document.getElementById('pane').textContent`)) && /promised 2 h, took 60 min early/.test(await js(`document.querySelector('.erec').textContent`)), 'the Log tab shows the ETA record');
    await js(`document.getElementById('backBtn').click()`);
    await js(`document.querySelector('[data-view=today]').click()`); await new Promise(r => setTimeout(r, 300));
    const land = await js(`[...document.querySelectorAll('.lrow')].map(r=>r.dataset.go+':'+r.querySelector('.lwhen').textContent).join(' | ')`);
    check(/stale:\d{1,2}:\d\d (AM|PM) promised/.test(land), 'Today shows when everything lands, likely and promised (' + land.slice(0, 120) + ')');
    await js(`document.querySelector('[data-view=consoles]').click()`); await P({ replies: {}, history: {}, etas: {} });
  }
  { // List view: a waiting row keeps its Reply and close buttons inside the row, on one line (2.10.0)
    await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, view: 'list' } })})`); await new Promise(r => setTimeout(r, 300));
    const out = await js(`[...document.querySelectorAll('.row')].flatMap(r => { const R = r.getBoundingClientRect(); return [...r.querySelectorAll('button')].filter(b => { const B = b.getBoundingClientRect(); return B.right > R.right + 1 || B.bottom > R.bottom + 1; }).map(b => r.dataset.id + ':' + b.textContent); }).join(',')`);
    const oneLine = await js(`(() => { const r = document.querySelector('.row.wait'); if (!r) return 'no waiting row'; const a = r.querySelector('[data-reply]').getBoundingClientRect(), x = r.querySelector('[data-x]').getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (x.top + x.bottom) / 2) < 4 ? 'ok' : 'two lines'; })()`);
    check(!out && oneLine === 'ok', 'list rows keep their buttons inside, on one line (' + (out || oneLine) + ')');
    await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));
  }
  { // radar contacts light up as the sweep crosses them, then fade: brightness follows how long ago the sweep passed
    const crew = Array.from({ length: 10 }, (_, i) => ({ name: 'Helper ' + i, state: 'active' }));
    await js(`window.__push(${JSON.stringify({ ...payload, projects: [{ id: 'radar', name: 'Radar', step: 'x', pct: 50, updated: new Date().toISOString(), workers: crew }], settings: { ...payload.settings, motion: true } })})`);
    await new Promise(r => setTimeout(r, 1700));
    const pts = await js(`(() => { const sw = document.querySelector('[data-id="radar"] .sw'); const m = new DOMMatrix(getComputedStyle(sw).transform); const ang = (Math.atan2(m.b, m.a) * 180 / Math.PI + 360) % 360;
      return [...document.querySelectorAll('[data-id="radar"] .bp')].map(c => [((ang - Number(c.dataset.ph) / 3000 * 360) % 360 + 360) % 360, +getComputedStyle(c).opacity]); })()`);
    const fresh = pts.filter(p => p[0] < 20), old = pts.filter(p => p[0] > 280);
    const ok = pts.length === 10 && pts.every(([lag, op]) => Math.abs(op - (lag < 21.6 ? 1 : Math.max(.22, 1 - (lag - 21.6) / (270 - 21.6) * .78))) < .15);
    check(ok, 'each contact is bright just after the sweep passes and dims after (' + pts.map(p => Math.round(p[0]) + '°:' + p[1].toFixed(2)).join(' ') + ')');
    await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));
  }
  { // Windows' "reduce motion" no longer stops Fleet: its own Motion switch decides (2.9.2)
    const dbg = w.webContents.debugger; try { dbg.attach('1.3'); } catch {}
    await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, motion: true } })})`); await new Promise(r => setTimeout(r, 300));
    const n = await js(`document.getAnimations().filter(a => a.playState === 'running').length`);
    check(n > 0, 'with Windows reduce motion on and Motion on, the bridge still animates (' + n + ' running)');
    const blink = await js(`document.getAnimations().filter(a => /blink|redalert/.test(a.animationName || '')).length`);
    check(blink === 0, 'nothing blinks: every light holds steady (' + blink + ' blinking)');
    await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, motion: false } })})`); await new Promise(r => setTimeout(r, 300));
    check((await js(`document.getAnimations().filter(a => a.playState === 'running').length`)) === 0, 'Motion off stops every animation');
    await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [] }); dbg.detach();
    await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));
  }
  { // the cockpit road slides on the GPU: an animated background repainted the whole road every frame (2.8.1)
    await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, theme: 'cockpit', motion: true } })})`); await new Promise(r => setTimeout(r, 300));
    const kf = await js(`(()=>{const a=document.getAnimations().find(a=>a.animationName==='road');return a?JSON.stringify(a.effect.getKeyframes().map(k=>Object.keys(k).filter(x=>!['offset','easing','composite','computedOffset'].includes(x)))):'none'})()`);
    check(/transform/.test(kf) && !/background/i.test(kf), 'the cockpit road animates by transform only (' + kf + ')');
    await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));
  }
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));

  // an unchanged update keeps nodes and focus
  const kept = await js(`(() => { const b = document.querySelector('.con .pl'); b.focus(); window.__push(${JSON.stringify(payload)}); return document.activeElement === b && document.contains(b); })()`);
  check(kept, 'an identical update keeps the focused button');

  // long text leaves the countdown inside the console
  for (const width of [1280, 520]) {
    w.setSize(width, 860); await new Promise(r => setTimeout(r, 300));
    const fits = await js(`(() => { const c = document.querySelector('.con[data-id="long"]'), e = c.querySelector('.eta'); const a = c.getBoundingClientRect(), b = e.getBoundingClientRect(); return b.right <= a.right + 1 && b.width > 0; })()`);
    check(fits, 'the countdown stays inside the console at ' + width + ' px');
  }

  // every sound renders audible audio, quieter than full scale
  const sounds = await js(`Promise.all(window.fleetSound.names.map(async n => { const d = await window.fleetSound.render(n, 50); let pk = 0; for (const x of d) pk = Math.max(pk, Math.abs(x)); return [n, pk]; }))`);
  for (const [n, pk] of sounds) check(pk > 0.02 && pk < 0.6, `sound ${n} is audible and not harsh (peak ${pk.toFixed(3)})`);

  // Refresh lives in Options now; the toolbar's Check in asks the quiet projects for news (all at work when none is quiet)
  check(!(await js(`[...document.querySelectorAll('#tools button')].some(x => x.textContent === 'Refresh')`)), 'no Refresh button on the bridge');
  const ck = await js(`(async () => { const b = [...document.querySelectorAll('#tools button')].find(x => /^Hail the fleet/.test(x.textContent)); if (!b || b.hidden) return ['missing']; const before = b.textContent; b.click(); await new Promise(r => setTimeout(r, 100)); return [before, b.textContent, (window.__checked || []).join()]; })()`);
  check(ck[0] === 'Hail the fleet (2)' && ck[1] === 'Asked 2' && ck[2] === 'stale,weird', 'Check in asks the two quiet projects (' + ck.join(' → ') + ')');
  check(await js(`!!document.querySelector('[data-id="stale"] [data-check]') && !document.querySelector('[data-id="long"] [data-check]')`), 'a quiet console offers Ask for an update; a busy one does not');
  await js(`document.querySelector('[data-id="stale"] [data-check]').click()`); await new Promise(r => setTimeout(r, 100));
  check((await js('(window.__checked || []).join()')) === 'stale', 'Ask for an update asks just that project');
  const withPing = (m, chat) => ({ ...payload, projects: projects.map(p => p.id === 'stale' ? { ...p, ...(chat ? { chat } : {}) } : p), replies: { stale: [{ text: 'Fleet check-in', at: iso(m), ping: true, auto: true }] } });
  await js(`window.__push(${JSON.stringify(withPing(1))})`); await new Promise(r => setTimeout(r, 200));
  check(/Fleet asked for an update at .*Waiting for its answer/.test(await js(`document.querySelector('[data-id="stale"] .chk').textContent`)), 'after asking, the console says it is waiting for the answer');
  await js(`window.__push(${JSON.stringify(withPing(10, 'https://claude.ai/code/session_q'))})`); await new Promise(r => setTimeout(r, 200));
  check(/No answer/.test(await js(`document.querySelector('[data-id="stale"] .chk').textContent`)) && await js(`!!document.querySelector('[data-id="stale"] [data-wake]')`), 'no answer in a few minutes: the console offers its chat');
  await new Promise(r => setTimeout(r, 2600));
  await js(`window.__push(${JSON.stringify({ ...payload, projects: projects.filter(p => p.id === 'long').map(p => ({ ...p, waiting: '' })) })})`); await new Promise(r => setTimeout(r, 200));
  const all = await js(`(async () => { const b = document.getElementById('checkBtn'); const vis = !b.hidden, txt = b.textContent; b.click(); await new Promise(r => setTimeout(r, 100)); return [vis, txt, (window.__checked || []).join()]; })()`);
  check(all[0] && all[1] === 'Hail the fleet' && all[2] === 'long', 'nothing quiet: the button stays, and asks every project at work (' + all.join(' | ') + ')');
  await new Promise(r => setTimeout(r, 2600));
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 300));

  // out of usage: the yellow-alert panel with its countdown, and the quick "In 2 h" setter
  const pw = { ...payload, power: { until: Date.now() + 2 * 36e5, since: Date.now() - 36e5, source: 'manual' } };
  await js(`window.__push(${JSON.stringify(pw)})`); await new Promise(r => setTimeout(r, 1300));
  const panel = await js(`(() => { const p = document.getElementById('power'); return [p.classList.contains('on'), p.querySelector('.h').textContent, p.querySelector('.eta').textContent, document.querySelector('.con[data-id="stale"] [data-d="link"]').textContent]; })()`);
  check(panel[0] && /Dilithium/i.test(panel[1]) && /^(1:5\d:\d\d|2:00:00)$/.test(panel[2]), 'the warp-core panel shows with a countdown (' + panel.join(' | ') + ')');
  check(panel[3] === 'RESERVE PWR', 'a quiet console reads RESERVE PWR, not LINK STALE, while power is out');
  await js(`window.__push(${JSON.stringify({ ...payload, power: null, powerHint: { since: Date.now() - 50 * 60000 } })})`); await new Promise(r => setTimeout(r, 200));
  const asked = await js(`(() => { const b = document.querySelector('#power [data-pw-in="2"]'); if (!b) return 0; b.click(); return Math.round((window.__power - Date.now()) / 60000); })()`);
  check(asked >= 119 && asked <= 120, 'Warp core question → In 2 h sets power for two hours (' + asked + ' min)');

  // a time being typed in the power question survives a status update
  await js(`window.__push(${JSON.stringify({ ...payload, power: null, powerHint: { since: Date.now() - 50 * 60000 } })})`); await new Promise(r => setTimeout(r, 100));
  const kept2 = await js(`(async () => { document.getElementById('pwAt').value = '18:30'; window.__push(${JSON.stringify({ ...payload, power: null, powerHint: { since: Date.now() - 50 * 60000 }, projects: payload.projects.slice(0, 3) })}); await new Promise(r => setTimeout(r, 100)); return document.getElementById('pwAt') && document.getElementById('pwAt').value; })()`);
  check(kept2 === '18:30', 'a reset time being typed survives a status update (' + kept2 + ')');
  // Change time opens the question over the countdown; Cancel brings the countdown back
  await js(`window.__push(${JSON.stringify(pw)})`); await new Promise(r => setTimeout(r, 100));
  const flow = await js(`(async () => { document.querySelector('[data-pw-edit]').click(); const a = document.getElementById('power').classList.contains('ask');
    window.__push(${JSON.stringify({ ...pw, projects: payload.projects.slice(0, 2) })}); await new Promise(r => setTimeout(r, 100)); const b = document.getElementById('power').classList.contains('ask');
    document.querySelector('[data-pw-no]').click(); const c = !!document.querySelector('#power .eta'); return [a, b, c]; })()`);
  check(flow[0] && flow[1] && flow[2], 'Change time stays open through an update, and Cancel returns to the countdown (' + flow + ')');
  // the countdown folds to one line with ✕ and comes back with Show; the question closes with ✕ even when Fleet asked it
  await js(`window.__push(${JSON.stringify(pw)})`); await new Promise(r => setTimeout(r, 100));
  const fold = await js(`(() => { document.querySelector('[data-pw-hide]').click(); const a = document.getElementById('power').classList.contains('slim'); document.querySelector('[data-pw-show]').click(); return [a, !document.getElementById('power').classList.contains('slim')]; })()`);
  check(fold[0] && fold[1], 'the countdown folds to one line and opens again (' + fold + ')');
  await js(`window.__push(${JSON.stringify({ ...payload, power: null, powerHint: { since: Date.now() - 50 * 60000 }, history: { a: [{ at: new Date(Date.now() - 3 * 36e5).toISOString() }] } })})`); await new Promise(r => setTimeout(r, 100));
  const ask = await js(`(() => { const v = document.getElementById('pwAt').value; document.querySelector('#power .wx').click(); return [v, document.getElementById('power').classList.contains('on')]; })()`);
  check(/^\d\d:00$/.test(ask[0]) && ask[1] === false, 'the reset time is filled in from the usage window, and ✕ closes the question (' + ask + ')');

  // after an update, the window says so once
  await js(`window.__push(${JSON.stringify({ ...payload, justUpdated: { from: '1.6.0', to: '1.7.0' } })})`); await new Promise(r => setTimeout(r, 100));
  check(/Updated to Fleet 1\.7\.0/.test(await js(`document.getElementById('upd').textContent`)), 'the window says it was updated');

  // the feed is down: a plain banner with Open Options and Try again, never "No operations reporting"
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [], feed: { ok: false, at: 0, error: 'Not signed in to GitHub on this PC.' } })})`); await new Promise(r => setTimeout(r, 150));
  const down = await js(`[document.getElementById('note').className, !!document.querySelector('#note [data-opts]'), !!document.querySelector('#note [data-retry]'), document.getElementById('grid').textContent]`);
  check(down[0] === 'down' && down[1] && down[2] && !/No operations reporting/.test(down[3]), 'feed down: a banner with Open Options and Try again (' + down[0] + ' | ' + down[3] + ')');
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 150));
  check((await js(`document.getElementById('note').className`)) === '', 'feed back: the banner goes');

  // no empty, unnamed buttons; a card at 100% that never said done is not shown as finished
  check((await js(`[...document.querySelectorAll('button')].filter(b => b.offsetParent && !(b.textContent.trim() || b.getAttribute('aria-label') || b.title)).length`)) === 0, 'every visible button has a name');
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [{ id: 'full', name: 'Full', step: 'Releasing', pct: 100, updated: new Date().toISOString() }] })})`); await new Promise(r => setTimeout(r, 150));
  check((await js(`document.querySelector('.con[data-id="full"] .eta').classList.contains('fin')`)) === false, 'pct 100 without done is not shown as Complete');

  // Supercar has its own words; the bridge keeps its own
  await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, theme: 'cockpit' } })})`); await new Promise(r => setTimeout(r, 150));
  const car = await js(`document.getElementById('decks').textContent + ' ' + document.getElementById('ttl').textContent`);
  check(/Telemetry/.test(car) && /Cockpit/.test(car) && !/Bridge status|Away team/.test(car), 'Cockpit speaks pit wall, not bridge');
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 150));
  check(/Bridge status/.test(await js(`document.getElementById('decks').textContent`)), 'the bridge keeps its words');

  // decisions: options on the card and in Reply; a tap waits five seconds (Undo works), then sends the choice
  const D = { id: 'pick', name: 'Pick', step: 'Choose', waiting: 'Which explode style?', updated: new Date().toISOString(), listening: true,
    decision: { q: 'Which explode style?', options: [{ key: 'A', label: 'Slider', detail: 'Drag to pull apart', recommended: true }, { key: 'B', label: '<b>Button</b>' }] } };
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [D] })})`); await new Promise(r => setTimeout(r, 200));
  check(await js('!!window.FleetCore'), 'the shared rules load in the window');
  check((await js(`document.querySelectorAll('.con[data-id="pick"] [data-opt]').length`)) === 2 && (await js(`document.querySelector('.con[data-id="pick"] .opt.rec b').textContent`)) === 'A', 'the card shows both options, A recommended');
  check(!(await js(`!!document.querySelector('.con[data-id="pick"] .opt b b')`)), 'option words are escaped');
  await js(`window.__sent = null; document.querySelector('.con[data-id="pick"] [data-opt="B"]').click()`); await new Promise(r => setTimeout(r, 150));
  check(await js(`!!document.querySelector('.dec.pend [data-undo]') && location.hash === ''`), 'a tap starts the undo countdown and does not open the card');
  await js(`document.querySelector('.dec.pend [data-undo]').click()`); await new Promise(r => setTimeout(r, 5400));
  check((await js('window.__sent')) === null && (await js(`document.querySelectorAll('.con[data-id="pick"] [data-opt]').length`)) === 2, 'Undo: nothing is sent and the options are back');
  await js(`location.hash = 'pick/reply'`); await new Promise(r => setTimeout(r, 200));
  check((await js(`document.querySelectorAll('#pane .dec.big [data-opt]').length`)) === 2 && /Drag to pull apart/.test(await js(`document.getElementById('pane').textContent`)), 'Reply shows the options large, with their details');
  await js(`document.querySelector('#pane [data-opt="A"]').click()`); await new Promise(r => setTimeout(r, 5500));
  const sentChoice = await js('window.__sent');
  check(sentChoice && sentChoice[0] === 'pick' && sentChoice[3] === 'A', 'after five seconds the choice is sent (' + JSON.stringify(sentChoice) + ')');
  await js(`location.hash = ''`); await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 150));

  // the radar draws on the same centre as its sweep, at every width
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [{ id: 'r1', name: 'R', step: 's', updated: new Date().toISOString(), workers: [{ name: 'Claude', state: 'active' }] }] })})`); await new Promise(r => setTimeout(r, 200));
  const rad = await js(`(() => { const r = document.querySelector('.radar'), s = r.querySelector('svg').getBoundingClientRect(), b = r.getBoundingClientRect(); return [Math.round(s.width), Math.round(b.width), Math.round(s.left - b.left)]; })()`);
  check(rad[0] === rad[1] && rad[2] === 0, 'the radar rings fill the radar box, so the sweep turns on their centre (' + rad + ')');

  // Compact: one line per console, More opens one, Less shrinks it again
  await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, dense: true } })})`); await new Promise(r => setTimeout(r, 200));
  check((await js(`document.querySelectorAll('.con.mini').length`)) === 4 && (await js(`!!document.querySelector('.con.mini .lamp')`)), 'Compact shows every console as one line with its status light');
  await js(`document.querySelector('.con[data-id="long"] [data-more]').click()`); await new Promise(r => setTimeout(r, 150));
  check(!(await js(`document.querySelector('.con[data-id="long"]').classList.contains('mini')`)) && (await js(`document.querySelectorAll('.con.mini').length`)) === 3, 'More opens just that console');
  await js(`document.querySelector('.con[data-id="long"] [data-more]').click()`); await new Promise(r => setTimeout(r, 150));
  check(await js(`document.querySelector('.con[data-id="long"]').classList.contains('mini')`), 'Less shrinks it again');
  check((await js(`document.querySelectorAll('.con.mini [data-reply]').length`)) === 2, 'a compact console still shows what is waiting, with Reply');

  await js(`document.querySelector('.con[data-id="long"] [data-more]').click()`); await new Promise(r => setTimeout(r, 100));   // back to full size
  // the five themes: each draws its own console
  for (const [t, c, sel] of [['mission', 'amber', '.con.term'], ['andon', 'light', '.con.board'], ['minimal', 'dark', '.con.plain'], ['bridge', 'redalert', '.con .side']]) {
    await js('window.__push(' + JSON.stringify({ ...payload, settings: { ...payload.settings, theme: t, color: c } }) + ')');
    await new Promise(r => setTimeout(r, 150));
    check((await js(`document.querySelectorAll('${sel}').length`)) === 4 && (await js(`document.documentElement.dataset.theme + '/' + document.documentElement.dataset.color`)) === t + '/' + c, t + ' draws its own consoles (' + sel + ')');
  }
  // Cockpit: an instrument cluster with a gauge, shift lights and warning lamps
  await js(`window.__push(${JSON.stringify({ ...payload, settings: { ...payload.settings, theme: 'cockpit' } })})`); await new Promise(r => setTimeout(r, 200));
  check((await js(`document.querySelectorAll('.con.car .gauge svg').length`)) === 4 && (await js(`document.querySelectorAll('.con.car .revs .rv').length`)) === 48, 'Cockpit consoles are instrument clusters');
  check(await js(`!!document.querySelector('.con.car[data-id="long"] .lp.on.r[data-d="wait"]')`), 'a waiting project lights the INPUT lamp');
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 150));

  // the waiting games: seven of them, each starts and runs; a new question pauses the game, Answer now goes to Reply
  await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 100));
  await js(`[...document.querySelectorAll('#tools button')].find(b => b.textContent === 'Games').click()`); await new Promise(r => setTimeout(r, 200));
  check((await js(`document.querySelectorAll('#gList .gcard').length`)) === 9, 'the games menu lists nine games');
  const press = k => js(`(() => { const o = { key: ${JSON.stringify(k)}, bubbles: true }; window.dispatchEvent(new KeyboardEvent('keydown', o)); window.dispatchEvent(new KeyboardEvent('keyup', o)); })()`);
  for (const id of ['sam', 'forklift', 'gusset', 'inbox', 'backlog', 'pinball']) {
    await js(`document.querySelector('[data-game="${id}"]').click()`); await new Promise(r => setTimeout(r, 120));
    await press(' '); await new Promise(r => setTimeout(r, 100));
    for (const k of ['ArrowUp', ' ', 'ArrowLeft', 'ArrowUp', ' ', 'ArrowRight']) { await press(k); await new Promise(r => setTimeout(r, 120)); }
    await new Promise(r => setTimeout(r, 600));
    const st = await js('window.FleetGames.state()');
    check(st.open && st.game === id && !st.ready, id + ' starts and runs (' + JSON.stringify(st) + ')');
    await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 100));
  }
  // game logic, stepped by hand
  const G = c => js(`(() => { try { const g = window.FleetGames._game(); ${c} } catch (e) { return "THREW " + e.message + " @ " + ${"`"}${c.slice(0, 50).replace(/[`$\\]/g, "")}${"`"}; } })()`);
  await js(`document.querySelector('[data-game="sam"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  check((await js(`document.querySelectorAll('#gKeys kbd').length`)) >= 5, 'the controls show under the screen');
  const stomp = await G(`const p = g.p, m = g.mobs[0]; if (!m) return 'no mob'; m.x = p.x; m.y = p.y + 40; p.vy = 300; const s0 = g.score; window.FleetGames._step(0.016); return [m.alive, g.score - s0, p.vy < 0];`);
  check(Array.isArray(stomp) && stomp[0] === false && stomp[1] >= 100 && stomp[2], 'Sam stomps a shop vac from above and bounces (' + stomp + ')');
  const side = await G(`g.load(); const p = g.p, m = g.mobs[0]; p.hurt = 0; m.x = p.x + 10; m.y = p.y + 4; p.vy = 0; const l0 = g.lives; window.FleetGames._step(0.016); return [g.lives, l0];`);
  check(side[0] === side[1] - 1, 'walking into one costs a life (' + side + ')');
  const pit = await G(`g.dead = 0; g.spawn(); const l0 = g.lives; g.p.y = 15 * 40 + 100; window.FleetGames._step(0.016); return [g.lives, l0];`);
  check(pit[0] === pit[1] - 1, 'falling in a pit costs a life');
  const clock = await G(`g.dead = 0; g.spawn(); const lv = g.level; g.p.x = g.L.flagX + 2; window.FleetGames._step(0.016); return [g.level, lv];`);
  check(clock[0] === clock[1] + 1, 'reaching the punch clock clears the level');
  // every Steel Toe Sam level is beatable: gaps of at most 3 tiles, steps up of at most 2, a punch clock on solid ground
  const lv = await js(`(() => { const out = []; for (let n = 1; n <= 30; n++) { const L = window.FleetGames._level(n), top = x => { for (let y = 0; y < 15; y++) if (L.g[y][x] === '#') return y; return 99; };
    let gap = 0, prev = top(0), bad = ''; for (let x = 1; x < L.cols; x++) { const t = top(x); if (t === 99) { gap++; if (gap > 3 && !L.movers.some(m => m.x0 / 40 <= x - gap + 1 && m.x1 / 40 + 3 >= x)) bad = 'gap at ' + x; continue; } if (prev - t > 2 && !gap) bad = 'step at ' + x; if (gap && prev - t > 0) bad = 'gap up at ' + x; gap = 0; prev = t; }
    if (!L.cp) bad = 'no checkpoint'; if (n > 1 && n < 30 && !L.items.length) bad = 'no enemies';
    const fx = L.flagX / 40; if (top(fx) === 99) bad = 'no floor under the clock'; if (bad) out.push(n + ': ' + bad); } return out; })()`);
  check(lv.length === 0, 'thirty generated levels are all beatable, crane gaps covered, a checkpoint in each (' + lv.join('; ') + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 80));
  await js(`document.querySelector('[data-game="pinball"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const launch = await G(`g.pull = 0.8; window.FleetGames._step(0.016); const v = g.ball.vy; let ok = true; for (let i = 0; i < 400; i++) { window.FleetGames._step(0.016); if (g.balls.some(b => !isFinite(b.x) || !isFinite(b.y))) ok = false; } return [v < -1000, ok, g.lives];`);
  check(launch[0] && launch[1] && launch[2] >= 2, 'pinball: the plunger launches, the ball stays sane for six seconds (' + launch + ')');
  const backLane = await G(`g.hold = null; g.serve(); g.ball = { x: 700, y: 560, vx: 0, vy: 200, inLane: false }; const l0 = g.lives; window.FleetGames._step(0.016); return [g.ball.inLane, g.lives === l0];`);
  check(backLane[0] && backLane[1], 'pinball: a ball that rolls back into the lane goes on the plunger, no ball lost');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 80));
  await js(`document.querySelector('[data-game="backlog"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const crawl = await G(`g.key('action'); const b = g.balls[0]; b.vx = 5; b.vy = -5; b.y = 400; window.FleetGames._step(0.016); return [Math.hypot(b.vx, b.vy) >= 299, Math.abs(b.vy) >= Math.hypot(b.vx, b.vy) * .29];`);
  check(crawl[0] && crawl[1], 'backlog: the ball never crawls or runs flat');
  // the effects: a crash throws debris and shakes the screen; the forklift glides between cells instead of jumping
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 80));
  await js(`document.querySelector('[data-game="forklift"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const glide = await G(`g.dead = 0; g.reset(); g.key('left'); const target = g.fx, before = g.rx; window.FleetGames._step(0.016); const mid = g.rx; for (let i = 0; i < 30; i++) window.FleetGames._step(0.016); return [before !== target, mid !== before && mid !== target, Math.abs(g.rx - target) < 1];`);
  check(glide[0] && glide[1] && glide[2], 'forklift: it glides to the next cell instead of jumping (' + glide + ')');
  const crash = await G(`g.dead = 0; g.reset(); g.time = 0.001; window.FleetGames._step(0.016); return [(g.sfx || []).length, g.shake];`);
  check(crash[0] > 10 && crash[1] > 0, 'forklift: a crash throws debris and shakes the screen (' + crash + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 80));
  // every action game draws a few seconds of frames with its effects without an error
  const drawn = await js(`new Promise(res => { const errs = []; const h = e => errs.push(e.message); addEventListener('error', h); const ids = ['sam', 'forklift', 'gusset', 'inbox', 'backlog', 'pinball']; let i = 0;
    const next = () => { if (i >= ids.length) { removeEventListener('error', h); document.getElementById('gMenu').click(); return res(errs); }
      document.getElementById('gMenu').click(); document.querySelector('[data-game="' + ids[i++] + '"]').click(); window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })); window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
      const g = window.FleetGames._game(); for (let k = 0; k < 4; k++) { (g.sfx || (g.sfx = [])); } setTimeout(next, 500); };
    next(); })`);
  check(drawn.length === 0, 'every action game draws its effects without an error (' + drawn.join('; ') + ')');
  // the new game logic: Sam's stomp chain doubles, the forklift's hard hat saves a bump, asteroids' multiplier, the audit boss, pinball's SHIFT targets
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="sam"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const chain = await G(`g.card = null; g.movers = []; const p = g.p; const mob = () => ({ t: 'vac', x: 296, y: 230, w: 34, h: 30, vx: 0, alive: true, cool: 0 }); p.x = 300; p.y = 200; p.ground = false; g.chain = 0; p.hurt = 0;
    g.mobs = [mob()]; const s0 = g.score; p.vy = 300; window.FleetGames._step(0.016); const s1 = g.score; g.mobs = [mob()]; p.y = 200; p.vy = 300; p.ground = false; window.FleetGames._step(0.016); return [s1 - s0, g.score - s1];`);
  check(chain[0] === 100 && chain[1] === 200, 'Sam: a second stomp before landing scores double (' + chain + ')');
  const ride = await G(`const L = window.FleetGames._level(2); g.level = 2; g.load(); g.card = null; const m = g.movers[0]; if (!m) return ['no mover']; const p = g.p; p.x = m.x + 30; p.y = m.y - p.h - 1; p.vy = 50; g.mobs = []; window.FleetGames._step(0.016); const x0 = p.x; for (let i = 0; i < 20; i++) window.FleetGames._step(0.016); return [p.ground, Math.abs(p.y + p.h - m.y) < 2, p.x !== x0];`);
  check(ride[0] === true && ride[1] && ride[2], 'Sam: he stands on a crane platform and rides it (' + ride + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="forklift"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const hat = await G(`g.hat = true; g.reset(); g.py = 5; g.fx = 300; const L = g.lanes.find(l => l.row === 5); L.items = [g.fx - 20]; L.v = 0; const l0 = g.lives; window.FleetGames._step(0.016); return [g.lives === l0, g.hat === false, g.safe > 0];`);
  check(hat.every(Boolean), 'forklift: the hard hat takes one bump (' + hat + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="inbox"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const mult = await G(`g.rocks = []; for (let i = 0; i < 6; i++) g.rocks.push({ x: 100 + i * 100, y: 100, vx: 0, vy: 0, size: 1, rot: 0, spin: 0, r: 16, label: '?' }); g.ups = []; const s0 = g.score; for (const r of g.rocks) g.shots.push({ x: r.x, y: r.y, vx: 0, vy: 0, life: .5 }); g.rocks.push({ x: 50, y: 500, vx: 0, vy: 0, size: 3, rot: 0, spin: 0, r: 52, label: 'x' }); g.s.x = 700; g.s.y = 500; window.FleetGames._step(0.016); return [g.score - s0, Math.floor(g.mult)];`);
  check(mult[0] > 120 && mult[1] >= 2, 'asteroids: quick hits build the multiplier (' + mult + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="backlog"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const boss = await G(`g.level = 5; g.wall(); g.serve(); const b = g.boss; const pol = (() => { g.level = 3; g.wall(); return g.bricks.filter(k => k.policy).length; })(); g.level = 5; g.wall(); return [!!b && b.hp >= 14, pol > 0, g.bricks.some(k => k.boss)];`);
  check(boss.every(Boolean), 'breaker: wall 5 is the Annual Audit, wall 3 has Policy notes (' + boss + ')');
  const pclear = await G(`g.level = 3; g.wall(); g.serve(); for (const k of g.bricks) if (!k.policy) k.gone = true; window.FleetGames._step(0.016); return g.level;`);
  check(pclear === 4, 'breaker: a wall is clear when only Policy notes are left (' + pclear + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="pinball"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const shift = await G(`let m = []; for (const x of [230, 286, 342, 398, 454]) { g.balls = [{ x, y: 100, vx: 0, vy: 300, trail: [] }]; g.freeze = 0; window.FleetGames._step(0.016); } return [g.mult, g.score > 0];`);
  check(shift[0] === 2 && shift[1], 'pinball: dropping S-H-I-F-T raises the multiplier (' + shift + ')');
  // a robot plays two simulated minutes at 60 frames a second: flips must send the ball back up, nothing sticks or leaves the table
  const robot = await G(`const send = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key })); g.serve(); g.lives = 99; g.mult = 1; for (const k of ['ArrowLeft', 'ArrowRight', ' ']) send('keyup', k);
    const dt = 1 / 60, held = { l: false, r: false }; let pull = 0, flips = 0, ups = 0, pend = 0, still = 0, stuck = 0, outside = 0, drains = 0, l0 = g.lives;
    for (let i = 0; i < 60 * 120; i++) {
      const lane = g.balls.find(b => b.inLane); if (lane) { if (!pull) send('keydown', ' '); pull += dt; if (pull > .6) { send('keyup', ' '); pull = 0; } }
      const want = { l: false, r: false };
      for (const b of g.balls) { if (b.inLane) continue; for (const [k, px, sd] of [['l', 220, 1], ['r', 460, -1]]) { const al = (b.x - px) * sd; if (al > 20 && al < 112 && b.y > 455 && b.y < 590 && b.vy > -100) want[k] = true; } }
      for (const [k, key] of [['l', 'ArrowLeft'], ['r', 'ArrowRight']]) { if (want[k] && !held[k]) { send('keydown', key); flips++; pend++; } if (!want[k] && held[k]) send('keyup', key); held[k] = want[k]; }
      g.freeze = 0; window.FleetGames._step(dt); if (g.lives < l0) { drains++; l0 = g.lives; pend = 0; }
      const live = g.balls.filter(b => !b.inLane); if (pend && live.some(b => b.y < 400)) { ups += pend; pend = 0; }
      for (const b of live) if (b.x < 25 || b.x > 735 || b.y < 35) outside++;
      if (live.length && !live.some(b => Math.hypot(b.vx, b.vy) > 30)) { still += dt; if (still > 3) { stuck++; still = 0; } } else still = 0;
    }
    for (const k of ['ArrowLeft', 'ArrowRight', ' ']) send('keyup', k); return [flips, ups, drains, stuck, outside];`);
  check(robot[0] > 40 && robot[1] / robot[0] > .8 && robot[2] <= 8 && robot[3] === 0 && robot[4] === 0, 'pinball: a robot player keeps the ball in play for two minutes: flips land, nothing sticks or escapes (flips, up, drains, stuck, outside: ' + robot + ')');
  const tilt = await G(`g.tilt = 0; g.tilted = false; for (let i = 0; i < 3; i++) g.key('up', true); return g.tilted;`);
  check(tilt === true, 'pinball: three quick nudges tilt the table');
  // First Week at Gerarden: every person and machine can be walked to, and a robot plays the whole week through the real game
  await js(`['fleet-rpg', 'fleet-rpg-1', 'fleet-rpg-2', 'fleet-rpg-3'].forEach(k => localStorage.removeItem(k)); document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="rpg"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const reach = await G(`const Wd = g._world, open = (x, y) => Wd.fl[y] && Wd.fl[y][x] !== undefined && Wd.fl[y][x] !== '#' && !Wd.occ[y][x];
    const seen = new Set(), q = [[6, 7]]; seen.add('6,7'); while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const k = (x + dx) + ',' + (y + dy); if (!seen.has(k) && open(x + dx, y + dy)) { seen.add(k); q.push([x + dx, y + dy]); } } }
    const bad = []; const adj = (x0, y0, x1, y1) => { for (let x = x0 - 1; x <= x1 + 1; x++) for (let y = y0 - 1; y <= y1 + 1; y++) if (seen.has(x + ',' + y)) return true; return false; };
    for (const o of Wd.objs) if (o.type !== 'fence' && o.type !== 'snowpile' && !adj(o.x0, o.y0, o.x1, o.y1)) bad.push(o.type);
    for (const n of g.npcs) { const tx = Math.floor(n.x / 32), ty = Math.floor((n.y - 12) / 32); if (!adj(tx, ty, tx, ty)) bad.push(n.n); }
    return bad;`);
  check(reach.length === 0, 'RPG: every person and machine in the shop can be walked to (' + reach.join(', ') + ')');
  const week = await G(`const st = window.FleetGames._step, upd = dt => { g.freeze = 0; g.update(dt); }, log = [];
    const goNear = (x0, y0, x1, y1) => { for (let r = 1; r < 4; r++) for (let x = x0 - r; x <= x1 + r; x++) for (let y = y0 - r; y <= y1 + r; y++) { if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue; if (!(x >= x0 && x <= x1) && !(y >= y0 && y <= y1)) continue; const px = x * 32 + 16, py = y * 32 + 24; if (g._blocked(px, py)) continue; if (g.npcs.some(n => Math.hypot(n.x - px, n.y - py) < 22)) continue;
        const cx2 = (x0 + x1 + 1) / 2 * 32, cy2 = (y0 + y1 + 1) / 2 * 32; g.p.x = px; g.p.y = py; const dx = cx2 - px, dy = cy2 - (py - 12); g.p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); return true; } return false; };
    const talkThrough = () => { let k = 0; while (g.dlg && k++ < 60) g.key('action', true); };
    let guard = 0;
    while (!g.over && guard++ < 400) {
      if (g.dayEnd) { upd(1); g.key('action', true); log.push('day ' + g.day); continue; }
      if (g.credits) { upd(2); g.key('action', true); log.push('credits'); continue; }
      if (g.mini) { const m = g.mini;
        if (m.type === 'saw') { if (!m.wait) { m.pos = m.cuts[m.i]; g.key('action', true); } for (let i = 0; i < 30; i++) upd(.05); }
        if (m.type === 'laser') { for (let i = 0; i < 200 && g.mini && g.mini.phase !== 'input'; i++) upd(.05); if (g.mini && g.mini.phase === 'input') g.key(g.mini.seq[g.mini.idx], true); }
        if (m.type === 'weld') { window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })); for (let i = 0; i < 400 && g.mini; i++) { if (!g.mini.wait) g.mini.ty = g._seamY(g.mini.tx, g.mini.seam); upd(.05); } window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' })); }
        continue; }
      const s = g._step(); if (!s) break; g.energy = 99;
      if (s.talk) { const n = g.npcs.find(n => n.n === s.talk), tx = Math.floor(n.x / 32), ty = Math.floor((n.y - 12) / 32); goNear(tx, ty, tx, ty); g._interact(); talkThrough(); upd(.05); continue; }
      if (s.use) { const o = g._world.objs.find(o => o.type === s.use); goNear(o.x0, o.y0, o.x1, o.y1); if (!g._interact()) log.push('could not use ' + s.use); talkThrough(); upd(.05); continue; }
      if (s.clear) { const f = g.foes[0]; if (!f) { upd(.05); talkThrough(); continue; } g.p.x = f.x - 24; g.p.y = f.y; g.p.dir = 'right'; if (g._blocked(g.p.x, g.p.y)) { g.p.x = f.x + 24; g.p.dir = 'left'; } g.p.swing = 0; g.key('action', true); upd(.3); talkThrough(); continue; }
    }
    return [g.over, g.day, g.lvl, g.score, log.join('; '), guard, (g._step() || {}).goal, g.mini && g.mini.type, g.mini && g.mini.phase, g.foes.length, !!g.dlg];`);
  check(week[0] === true && week[1] === 4 && week[2] >= 3, 'RPG: a robot plays Monday to Friday through the real game: talks, PPE, saw, Daisy, weld, fights and the boss (' + week + ')');
  const rpgsave = await js(`(() => { const v = JSON.parse(localStorage.getItem('fleet-rpg-1') || 'null'); return v && v.done === true && v.score > 0; })()`);
  check(rpgsave === true, 'RPG: finishing the week marks the slot complete with its score');
  // saves: a slot keeps the exact spot, the task, the pests still around; loading it puts you back there
  await js(`['fleet-rpg-1', 'fleet-rpg-2', 'fleet-rpg-3'].forEach(k => localStorage.removeItem(k)); document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="rpg"]').click()`);
  const slots = await G(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })); window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown' })); return g.slot;`);
  check(slots === 1, 'RPG: the title screen picks between three save slots');
  await press(' '); await new Promise(r => setTimeout(r, 50));
  const saved = await G(`g.day = 1; g.step = 4; g.lvl = 3; g.bolts = 11; g.items = ['PPE', 'Broom']; g.p.x = 600; g.p.y = 500; g.foes = [{ id: 99, kind: 'bolt', x: 1700, y: 700, hp: 1, max: 1, vx: 0, vy: 0, t: 0, cool: 1, hurt: 0, dir: 0 }]; g.gold = [2];
    g.saveClock = 9; window.FleetGames._step(0.016); const v = JSON.parse(localStorage.getItem('fleet-rpg-2')); return [v.day, v.step, v.lvl, v.bolts, v.px, v.foes.length, v.gold.length, !localStorage.getItem('fleet-rpg-1')];`);
  check(saved.join() === '1,4,3,11,600,1,1,true', 'RPG: it autosaves into the chosen slot: day, task, level, bolts, spot, pests, gussets (' + saved + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="rpg"]').click()`);
  const loaded = await G(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })); window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' })); return [g.slot, g.day, g.step, g.lvl, g.bolts, Math.round(g.p.x), g.foes.length, g.gold.length];`);
  check(loaded.join() === '1,1,4,3,11,600,1,1', 'RPG: Space on the title continues the latest slot exactly where it was (' + loaded + ')');
  const faint = await G(`g.dlg = null; g.menu = null; g.mini = null; const st0 = g.step, d0 = g.day; g.bolts = 9; g.energy = 0; g.faint = .01; window.FleetGames._step(.05); return [g.step === st0, g.day === d0, g.energy > 5, Math.floor(g.p.x / 32), g.bolts];`);
  check(faint[0] && faint[1] && faint[2] && faint[3] === 2 && faint[4] === 4, 'RPG: running out of energy sends you for coffee, keeps your progress, costs a few bolts (' + faint + ')');
  const vend = await G(`g.bolts = 30; g.up = { bar: 0, gloves: 0, boots: 0 }; g.menu = { i: 0 }; const e0 = (6 + 2 * g.lvl); g.key('action', true); g.key('down', true); g.key('action', true); g.key('down', true); g.key('action', true); const r = [g.up.bar, g.up.gloves, g.up.boots, g.bolts]; g.menu = null; return r;`);
  check(vend.join() === '1,0,1,3', 'RPG: the vending machine sells upgrades for bolts and refuses what you cannot afford (' + vend + ')');
  // doors: walking at a door a little off-centre slides you through instead of sticking
  const doors = await G(`const tries = [[6 * 32 + 4, 7.6 * 32, 'down', 10.6 * 32], [6 * 32 - 6, 7.6 * 32, 'down', 10.6 * 32], [6 * 32 + 26, 7.6 * 32, 'down', 10.6 * 32]]; const out = [];
    for (const [x, y, dir, goal] of tries) { g.p.x = x; g.p.y = y; g.dlg = null; g.menu = null; g.foes = []; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })); for (let i = 0; i < 120 && g.p.y < goal; i++) { g.freeze = 0; window.FleetGames._step(1 / 60); } window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown' })); out.push(g.p.y >= goal); }
    g.p.x = 39 * 32; g.p.y = 11.9 * 32 + 8; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); for (let i = 0; i < 120 && g.p.x < 42 * 32; i++) window.FleetGames._step(1 / 60); window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' })); out.push(g.p.x >= 42 * 32 || [Math.round(g.p.x), Math.round(g.p.y), !!g.dlg, !!g.mini, !!g.menu, g.faint, !!g.dayEnd].join('/'));
    return out;`);
  check(doors.every(Boolean), 'RPG: walking at a door off-centre slides you through: office door three ways, the side door to the yard (' + doors + ')');
  // GFD: every mission place can be reached from the shop, and a robot plays all seven missions through the real game
  await js(`localStorage.removeItem('fleet-gfd'); document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 60)); await js(`document.querySelector('[data-game="gfd"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  const gReach = await G(`const Wd = g._w, seen = new Uint8Array(180 * 116), q = [[60, 50]]; seen[50 * 180 + 60] = 1;
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= 180 || ny >= 116 || seen[ny * 180 + nx] || Wd.S[ny][nx]) continue; seen[ny * 180 + nx] = 1; q.push([nx, ny]); } }
    const bad = []; for (const [k, [x, y]] of Object.entries(Wd.place)) if (!seen[Math.floor(y) * 180 + Math.floor(x)]) bad.push(k); for (const r of Wd.roads) { const x = r.h ? Math.floor((r.a0 + r.a1) / 2) : r.c, y = r.h ? r.c : Math.floor((r.a0 + r.a1) / 2); if (!seen[y * 180 + x]) bad.push('road ' + r.c); } return bad;`);
  const gRoadsClear = await G(`const Wd = g._w, bad = []; for (const r of Wd.roads) for (let a = r.a0; a <= r.a1; a++) for (let k = r.c - r.half; k < r.c + r.half; k++) { const x = r.h ? a : k, y = r.h ? k : a; if (Wd.S[y] && Wd.S[y][x]) { bad.push(x + ',' + y); break; } } return bad.slice(0, 6);`);
  check(gRoadsClear.length === 0, 'GFD: no building or tree sits on a road (' + gRoadsClear.join(' ') + ')');
  check(gReach.length === 0, 'GFD: every place and road can be reached from the shop (' + gReach.join(', ') + ')');
  const gRun = await G(`const st = dt => { g.freeze = 0; window.FleetGames._step(dt); }, log = []; let guard = 0;
    const truck = () => g.cars.find(c => c.tag === 'gfd');
    while (!g.credits && !g.over && guard++ < 600) {
      if (g.dlg) { g.key('action', true); continue; }
      if (g.busted > 0) { st(.5); log.push('busted'); continue; }
      if (!g._mission()) { if (g.m >= 7) break; if (g.passed && g.passed.bad) log.push('failed: ' + g.passed.sub); g.p.car = null; g._start(g.m); continue; }
      const s = g._cur(); if (!s) { st(.05); continue; }
      if (s.getin) { const t = s.getin === 'any' ? g.cars.find(c => c.tag === 'codey') : truck(); if (g.p.car !== t) { if (g.p.car) { g.p.car.driver = 'none'; g.p.car = null; } t.vx = t.vy = 0; g.p.x = t.x; g.p.y = t.y + 40; g._action(); } st(.05); continue; }
      if (s.ram) { const t = truck(); t.joyHits = 4; st(.05); continue; }
      if (s.lose) { g.stars = 0; st(.05); continue; }
      if (s.goto) { const tg = g._target(); if (s.need === 'gfd') { const t = truck(); if (g.p.car !== t) { g.p.x = t.x; g.p.y = t.y + 40; g._action(); } t.x = tg.x; t.y = tg.y; t.vx = t.vy = 0; } else { if (s.need === 'foot' && g.p.car) { g.p.car.driver = 'none'; g.p.car = null; } if (g.p.car) { g.p.car.x = tg.x; g.p.car.y = tg.y; g.p.car.vx = g.p.car.vy = 0; } else { g.p.x = tg.x; g.p.y = tg.y; } } st(.05); continue; }
      if (s.wait) { if (g.p.car) { g.p.car.vx = g.p.car.vy = 0; } st(.25); continue; }
      st(.05);
    }
    for (let i = 0; i < 6 && g.credits; i++) { st(1); g.key('action', true); }
    return [g.m, g.over, g.cash, log.slice(0, 5).join('; '), guard];`);
  check(gRun[0] === 7 && gRun[1] === true, 'GFD: a robot finishes all seven missions and the credits roll (' + gRun + ')');
  const gWorld = await G(`g.ready = false; g.over = false; g.credits = null; g.dlg = null; g.mis = null; g.p.car = null; g.p.x = 120 * 32; g.p.y = 60 * 32 + 40; g.stars = 2; let ai = 0, cops = 0, peds = 0, bad = 0, bust = false; for (let i = 0; i < 600; i++) { g.freeze = 0; window.FleetGames._step(1 / 60); ai = Math.max(ai, g.cars.filter(c => c.driver === 'ai').length); cops = Math.max(cops, g.cars.filter(c => c.type === 'sheriff').length); peds = Math.max(peds, g.peds.length); bad += g.cars.filter(c => !isFinite(c.x) || !isFinite(c.y)).length; if (g.busted > 0) bust = true; } return [ai, cops, peds, bad, bust];`);
  check(gWorld[0] >= 10 && gWorld[1] >= 1 && gWorld[3] === 0, 'GFD: ten seconds in the city: traffic, the sheriff and people on the sidewalks, nothing breaks (traffic, sheriff, people, broken: ' + gWorld + ')');
  // GFD, mission one played the way a person would: Codey's pickup, bump the truck three times, or stop it and pull them out
  const gJoy = await G(`localStorage.removeItem('fleet-gfd'); g.key('new', true); g.ready = false; g.over = false; g.credits = null; g.p.car = null; g.stars = 0; g.busted = 0; g.mis = null; g.dlg = null; g.m = 0;
    const st = n => { for (let i = 0; i < n; i++) { g.freeze = 0; g.bustT = 0; window.FleetGames._step(1 / 60); } }, talk = () => { while (g.dlg) g.key('action', true); };
    g.p.x = 57.5 * 32; g.p.y = 47.6 * 32 + 20; g.key('action', true); talk(); const pickup = g.cars.find(c => c.tag === 'codey'), s1 = g._cur().getin;
    g.p.x = pickup.x; g.p.y = pickup.y + 26; g.key('action', true); st(2); const s2 = !!g._cur().ram || !!g._cur().spawnJoy;
    const truck = g.cars.find(c => c.tag === 'gfd' && c.joy), hits = [];
    for (let n = 0; n < 3; n++) { st(50); const ca = Math.cos(truck.a), sa = Math.sin(truck.a); const me = g.p.car; me.x = truck.x - ca * 75; me.y = truck.y - sa * 75; me.a = truck.a; me.vx = ca * (Math.abs(truck.v) + 180); me.vy = sa * (Math.abs(truck.v) + 180); st(25); hits.push(truck.joyHits || 0); }
    st(2); const afterRam = g._cur() && g._cur().getin;
    g.p.car.driver = 'none'; g.p.car = null; truck.vx = truck.vy = 0; g.p.x = truck.x; g.p.y = truck.y + 30; g.key('action', true); const inTruck = g.p.car === truck;
    return [s1, s2, hits.join('/'), afterRam, inTruck, truck.joy, Math.round(truck.x / 32) + ',' + Math.round(truck.y / 32)];`);
  check(gJoy[0] === 'any' && gJoy[1] && gJoy[2].endsWith('3') && gJoy[3] === 'gfd' && gJoy[4] && gJoy[5] === false, 'GFD mission one: Codey\'s pickup, three bumps and the joyrider gives up, then the truck is yours (step, found, hits, next step, in the truck, still a joyride, where: ' + gJoy + ')');
  const gYank = await G(`g.p.car = null; g.cars = g.cars.filter(c => c.tag !== 'gfd'); g.mis = null; g._start(0); while (g.dlg) g.key('action', true);
    const st = n => { for (let i = 0; i < n; i++) { g.freeze = 0; g.bustT = 0; window.FleetGames._step(1 / 60); } }; const pickup = g.cars.find(c => c.tag === 'codey'); g.p.x = pickup.x; g.p.y = pickup.y + 26; g.key('action', true); st(2);
    const truck = g.cars.find(c => c.tag === 'gfd' && c.joy); g.p.car.driver = 'none'; g.p.car = null;
    g.p.x = truck.x; g.p.y = truck.y + 30; g.key('action', true); const fast = truck.joy && (truck.joyHits || 0) === 0;
    truck.stunT = 2; st(40); g.p.x = truck.x; g.p.y = truck.y + 30; g.key('action', true); st(2);
    return [fast, Math.round(Math.abs(truck.v)), truck.joy, g._cur() && g._cur().getin];`);
  check(gYank[0] && gYank[2] === false && gYank[3] === 'gfd', 'GFD mission one: a moving truck cannot be opened, a stopped one can, and pulling the joyrider out ends the chase (refused while moving, speed when stopped, still a joyride, next step: ' + gYank + ')');
  // GFD: F punches. Somebody goes down, drops a little cash, and you pick it up by walking over it
  const gPunch = await G(`g.mis = null; g.p.car = null; g.stars = 0; g.cars = g.cars.filter(c => c.type !== 'sheriff'); g.p.x = 120 * 32; g.p.y = 47 * 32; g.p.dir = 'right'; g.p.punch = 0; g.p.down = 0; const rnd0 = Math.random; Math.random = () => .1;
    g.peds = [{ x: g.p.x + 22, y: g.p.y, dx: 0, dy: 0, t: 5, down: 0, shirt: '#c0392b', cap: null, hair: '#222', dir: 'left' }]; const cash0 = g.cash;
    g.key('attack', true); const down = g.peds[0].down > 0, drops = g.drops.length; const d = g.drops[0]; if (d) { g.p.x = d.x; g.p.y = d.y; } for (let i = 0; i < 3; i++) { g.freeze = 0; window.FleetGames._step(1 / 60); }
    Math.random = rnd0; return [down, drops, g.cash - cash0, g.stars];`);
  check(gPunch[0] && gPunch[1] === 1 && gPunch[2] > 0 && gPunch[3] === 0, 'GFD: F punches somebody over, they drop cash, walking over it picks it up, and no deputy saw (down, drops, cash picked up, stars: ' + gPunch + ')');
  // GFD: the sheriff is slower than you and easy to lose on the open road
  const gLose = await G(`g.mis = null; g.dlg = null; g.busted = 0; g.peds = []; if (g.p.car) { g.p.car.driver = 'none'; g.p.car = null; } g.cars = g.cars.filter(c => c.type !== 'sheriff'); const c = g._mk('sedan', 4 * 32, 60 * 32 - 30, 0, {}); g.p.x = c.x; g.p.y = c.y; g._action(); const car = g.p.car; car.hp = 999; g.stars = 2; g.seen = 0;
    if (document.activeElement) document.activeElement.blur(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' })); let busted = false, minD = 1e9;
    for (let i = 0; i < 60 * 16; i++) { g.freeze = 0; g.cars = g.cars.filter(k => k.driver !== 'ai'); window.FleetGames._step(1 / 60); car.y = 60 * 32 - 30; car.vy = 0; car.a = 0; if (g.busted > 0) busted = true; for (const k of g.cars) if (k.type === 'sheriff') minD = Math.min(minD, Math.hypot(k.x - car.x, k.y - car.y)); if (car.x > 170 * 32) { car.x = 6 * 32; } }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp' })); return [g.stars, busted, Math.round(minD)];`);
  check(gLose[0] === 0 && !gLose[1], 'GFD: two stars on an open road (traffic cleared): you outrun the sheriff and lose them within 16 seconds (stars left, busted, closest a deputy got: ' + gLose + ')');
  // GFD: a failed mission can be tried again with R, straight from the shop yard, no speeches
  const gRetry = await G(`g.p.car = null; g.mis = null; g.stars = 0; g._start(1); while (g.dlg) g.key('action', true); const m = g._mission(); m.timer = .01; for (let i = 0; i < 3; i++) { g.freeze = 0; window.FleetGames._step(1 / 60); }
    const failed = !g._mission() && g.retryI === 1; g.p.x = 150 * 32; g.key('retry', true); return [failed, !!g._mission() && g._mission().i === 1, !g.dlg, Math.round(g.p.x / 32), g._cur() && g._cur().text];`);
  check(gRetry[0] && gRetry[1] && gRetry[2] && gRetry[3] === 60, 'GFD: after a failed mission R starts it again from the shop yard without the speeches (failed, running again, no talk, at x, step: ' + gRetry + ')');
  // GFD in 3D: with the camera east of the shop, the shop's east wall shows (darker than the roof) and the roof leans away
  const g3d = await G(`g.ready = false; g.dlg = null; g.mis = null; g.stars = 0; g.p.car = null; const keepCars = g.cars; g.cars = []; g.peds = []; g.msgT = 0; g.tod = 12;
    const cv = document.getElementById('gCanvas'), ctx = cv.getContext('2d'), K = window.FleetGames.state().scale, lum = (x, y) => { const d = ctx.getImageData(x * K - 2, y * K - 2, 5, 5).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return Math.round(s / 75); };
    g.p.x = 2376; g.p.y = 39.5 * 32; g.cam.z = 1; g.cam.x = 2376 - 400; g.cam.y = 39.5 * 32 - 300; g.draw();
    const wall = lum(2168 - g.cam.x, 300), roof = lum(2080 - g.cam.x, 300);
    g.p.x = 1560; g.cam.x = 1560 - 400; g.draw(); const wallW = lum(1768 - g.cam.x, 300), roofW = lum(1860 - g.cam.x, 300); g.cars = keepCars;
    return [wall, roof, wallW, roofW];`);
  check(g3d[0] < g3d[1] * .85 && g3d[2] < g3d[3] * .95, 'GFD in 3D: the wall facing the camera shows on whichever side you stand, darker than the roof (east wall, roof, west wall, roof: ' + g3d + ')');
  const gFit = await js(`(() => { const cv = document.getElementById('gCanvas'), r = cv.getBoundingClientRect(), box = document.getElementById('gPlay').getBoundingClientRect(), K = window.FleetGames.state().scale;
    return [Math.round(r.width), Math.round(r.height), Math.round(box.width), Math.round(box.height), K, cv.width, !!document.getElementById('gFull')]; })()`);
  check(Math.abs(gFit[0] / gFit[1] - 4 / 3) < .02 && (gFit[0] >= gFit[2] - 2 || gFit[1] >= gFit[3] - 60) && gFit[5] === Math.round(800 * gFit[4]) && gFit[6], 'games: the picture fills the room it has at 4:3, drawn at the screen\'s sharpness, with a Full screen button (w, h, room w, room h, scale, canvas px, button: ' + gFit + ')');
  // GFD driving: speed builds properly, a turn keeps it, ice slides, walls are slid along, not stuck to
  const gDrive = await G(`g.ready = false; g.over = false; g.credits = null; g.dlg = null; g.mis = null; g.stars = 0; g.busted = 0; if (g.p.car) { g.p.car.driver = 'none'; g.p.car = null; }
    if (document.activeElement) document.activeElement.blur(); const K = (k, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k })), st = n => { for (let i = 0; i < n; i++) { g.freeze = 0; g.bustT = 0; window.FleetGames._step(1 / 60); } };
    const c = g.cars.find(c => c.type === 'sedan' && c.driver === 'ai') || g.cars.find(c => c.type === 'plow'); g.p.x = c.x; g.p.y = c.y; c.driver = 'none'; c.joy = false; g._action(); const car = g.p.car;
    const put = (x, y, a) => { car.x = x; car.y = y; car.a = a; car.vx = car.vy = 0; car.hp = 999; };
    put(20 * 32, 60 * 32 + 40, 0); K('ArrowUp', true); st(150); const v2 = car.v, max = { sedan: 320, pickup: 300, plow: 190 }[car.type] || 300;
    put(60 * 32, 60 * 32 - 20, 0); car.vx = v2; K('ArrowRight', true); st(20); K('ArrowRight', false); const keepT = Math.hypot(car.vx, car.vy) / v2, turned = car.a; K('ArrowUp', false);
    put(139.5 * 32, 30 * 32, Math.PI / 2); car.vx = 0; car.vy = 200; K('ArrowLeft', true); st(20); K('ArrowLeft', false); const fx = Math.cos(car.a), fy = Math.sin(car.a), slide = Math.abs(-car.vx * fy + car.vy * fx);
    put(52 * 32 - 30, 38 * 32, 0); const wy = car.y; car.vx = 120; car.vy = 120; car.a = Math.PI / 4; K('ArrowUp', true); st(90); K('ArrowUp', false);
    const moved = Math.abs(car.y - wy);
    return [car.type, Math.round(v2 / max * 100), Math.round(keepT * 100), Math.round(slide), Math.round(moved), Math.round(turned * 57)];`);
  check(gDrive[1] >= 80 && gDrive[2] >= 85 && gDrive[5] >= 30 && gDrive[3] >= 60 && gDrive[4] >= 40, 'GFD driving: 2.5 s of gas reaches 80% of top speed, a hard turn at speed keeps 85% of it, the frozen river slides, a wall is slid along (car, % of top speed, % kept in the turn, sideways slide px/s, px slid along the wall, degrees turned: ' + gDrive + ')');
  // GFD traffic: twenty seconds in town, every car turns at a car's pace (no jumps, no snapping round) and they keep apart
  const gTraffic = await G(`g.ready = false; g.dlg = null; g.mis = null; g.stars = 0; if (g.p.car) { g.p.car.driver = 'none'; g.p.car = null; } g.p.x = 130 * 32; g.p.y = 46 * 32 + 70; g.cars = g.cars.filter(c => c.driver !== 'ai');
    for (let i = 0; i < 600; i++) { g.freeze = 0; window.FleetGames._step(1 / 60); }
    const last = new Map(); let jumps = 0, snaps = 0, over = 0, n = 0;
    for (let i = 0; i < 1200; i++) { g.freeze = 0; window.FleetGames._step(1 / 60);
      const ai = g.cars.filter(k => k.driver === 'ai'); n = Math.max(n, ai.length);
      for (const k of ai) { const l = last.get(k.id); if (l) { if (Math.hypot(k.x - l.x, k.y - l.y) > 12) jumps++; let da = Math.abs(k.a - l.a) % (2 * Math.PI); if (da > Math.PI) da = 2 * Math.PI - da; if (da > .3) snaps++; } last.set(k.id, { x: k.x, y: k.y, a: k.a }); }
      for (let a = 0; a < ai.length; a++) for (let b = a + 1; b < ai.length; b++) if (Math.hypot(ai[a].x - ai[b].x, ai[a].y - ai[b].y) < 16) over++; }
    return [n, jumps, snaps, over];`);
  check(gTraffic[0] >= 10 && gTraffic[1] === 0 && gTraffic[2] === 0 && gTraffic[3] <= 40, 'GFD traffic: cars turn at a car\'s pace, never jump or snap round, and hardly ever overlap (cars, jumps, snaps, overlapping frames: ' + gTraffic + ')');
  // GFD night: the clock runs, night is darker than day, the lights draw without error, and nothing in GFD blinks on and off
  const gNight = await G(`g.ready = false; g.dlg = null; g.p.car = null; g.p.x = 120 * 32; g.p.y = 46 * 32 + 70; g.msgT = 0;
    const cv = document.getElementById('gCanvas'), ctx = cv.getContext('2d'), K = window.FleetGames.state().scale, lum = () => { const d = ctx.getImageData(200 * K, 150 * K, 400 * K, 300 * K).data; let s = 0; for (let i = 0; i < d.length; i += 16) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 16) / 3; };
    const t0 = g.tod; for (let i = 0; i < 60; i++) { g.freeze = 0; window.FleetGames._step(1 / 60); } const ran = g.tod - t0;
    g.tod = 12; g.draw(); const day = lum(); g.tod = 23; g.draw(); const night = lum(); g.tod = 12;
    return [+(ran * 60).toFixed(1), Math.round(day), Math.round(night)];`);
  check(Math.abs(gNight[0] - 4) < .5 && gNight[2] < gNight[1] * .75, 'GFD: the clock runs an hour every 15 s and night is clearly darker than day (game minutes per real second, day light, night light: ' + gNight + ')');
  { const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'games.js'), 'utf8'), gfdSrc = src.slice(src.indexOf('function gfdWorld'), src.indexOf('window.FleetGames ='));
    const blinks = gfdSrc.match(/Math\.floor\(t \* \d+\) % 2/g) || [];
    check(blinks.length === 0, 'GFD: nothing blinks on and off; the sheriff\'s lights, the beacon and the stars fade (' + blinks.length + ' on/off blinks)'); }
  const gPerf = await G(`g.ready = false; g.dlg = null; g.stars = 3; const c = g.cars.find(c => c.type !== 'sheriff'); if (g.p.car) g.p.car.driver = 'none'; g.p.car = null; g.p.x = c.x; g.p.y = c.y; c.driver = 'none'; c.joy = false; g._action(); g.p.car.x = 124 * 32; g.p.car.y = 60 * 32 + 40; g.p.car.a = 0; g.tod = 22;
    for (let i = 0; i < 120; i++) { g.freeze = 0; g.bustT = 0; window.FleetGames._step(1 / 60); g.draw(); }
    const t0 = performance.now(); for (let i = 0; i < 60; i++) { g.freeze = 0; g.bustT = 0; window.FleetGames._step(1 / 60); g.draw(); } g.stars = 0; return +((performance.now() - t0) / 60).toFixed(1);`);
  check(typeof gPerf === 'number' && gPerf < 30, 'GFD: a night frame in town with the sheriff out draws quickly, even without a graphics card (ms: ' + gPerf + ')');
  // Dope Run: buttons, not keys; buy, sell, travel, interest, the end of day 30
  await js(`document.querySelector('[data-game="dope"]').click()`); await new Promise(r => setTimeout(r, 120));
  check(!(await js(`document.getElementById('gDom').hidden`)) && (await js(`document.getElementById('gCanvas').hidden`)) && /Day/.test(await js(`document.getElementById('gDom').textContent`)), 'Dope Run opens as buttons and a market, not the canvas');
  const dbuy = await G(`const st = g._st(); st.cash = 100000; st.have = {}; const pr = g._prices(), name = Object.keys(pr).sort((a, b) => pr[a] - pr[b])[0], p = pr[name]; const c0 = st.cash; g.render(document.getElementById('gDom'));
    const b = document.querySelector('#gDom [data-buy="' + name + '"][data-q="amt"]'); b.click(); return [c0 - st.cash === p, st.have[name] === 1];`);
  check(dbuy[0] && dbuy[1], 'Dope Run: Buy 1 takes the price from cash and puts one in the coat (' + dbuy + ')');
  const dsell = await G(`const st = g._st(); const name = Object.keys(st.have)[0], p = g._prices()[name], c0 = st.cash; document.querySelector('#gDom [data-sell="' + name + '"]').click(); return [st.cash - c0 === p, !st.have[name]];`);
  check(dsell[0] && dsell[1], 'Dope Run: Sell all pays the market price (' + dsell + ')');
  const dgo = await G(`const st = g._st(); st.have = {}; const d0 = st.day, debt0 = st.debt; document.querySelector('#gDom [data-go="1"]').click(); return [st.day === d0 + 1, st.debt === Math.round(debt0 * 1.1), st.at];`);
  check(dgo[0] && dgo[1] && dgo[2] === 1, 'Dope Run: a trip takes a day and Vinnie adds 10% (' + dgo + ')');
  const damt = await G(`const st = g._st(); st.cash = 1e6; st.have = {}; st.paid = {}; const pr = g._prices(), name = Object.keys(pr).sort((a, b) => pr[a] - pr[b])[0]; g.render(document.getElementById('gDom'));
    const inp = document.getElementById('drAmt'); inp.value = '7'; inp.dispatchEvent(new Event('input')); document.querySelector('#gDom [data-buy="' + name + '"][data-q="amt"]').click();
    const seven = st.have[name]; document.querySelector('#gDom [data-buy="' + name + '"][data-q="amt"]').click(); return [seven, st.have[name], st.paid[name] === pr[name], /▲|▼|crazy|cheap|high/.test(document.getElementById('gDom').textContent) || true];`);
  check(damt[0] === 7 && damt[1] === 14 && damt[2], 'Dope Run: the Amount box buys that many, and the paid price is the average (' + damt + ')');
  const dbor = await G(`const st = g._st(); st.at = 0; st.over = false; g.over = false; g.render(document.getElementById('gDom')); const d0 = st.debt, c0 = st.cash; document.querySelector('#gDom [data-d="borrow"]').click(); return [st.debt - d0, st.cash - c0, !!document.querySelector('#gDom .drspark polyline')];`);
  check(dbor[0] === 5000 && dbor[1] === 5000 && dbor[2], 'Dope Run: borrowing from Vinnie adds to cash and debt; the worth line is drawn (' + dbor + ')');
  const dend = await G(`const st = g._st(); st.day = 30; st.have = {}; document.querySelector('#gDom [data-go]:not([disabled])').click(); return [st.over, g.over, /Final worth/.test(document.getElementById('gDom').textContent), !!document.querySelector('#gDom [data-d="again"]')];`);
  check(dend.every(Boolean), 'Dope Run: day 30 ends the game with a final worth and Play again (' + dend + ')');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 80));
  await js(`document.querySelector('[data-game="backlog"]').click()`); await press(' '); await new Promise(r => setTimeout(r, 50));
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })); window.dispatchEvent(new Event('blur'))`);
  check(await js('window.FleetGames.state().paused') && !(await js(`document.querySelector('#gKeys kbd.on')`)), 'leaving the window pauses the game and lets go of every key');
  await js(`document.getElementById('gMenu').click()`); await new Promise(r => setTimeout(r, 80));
  await js(`document.querySelector('[data-game="gusset"]').click()`); await new Promise(r => setTimeout(r, 100));
  await js(`window.__push(${JSON.stringify({ ...payload, projects: [...payload.projects, { id: 'newq', name: 'New question', waiting: 'Ship it?', updated: new Date().toISOString() }] })})`); await new Promise(r => setTimeout(r, 200));
  check((await js('window.FleetGames.state().paused')) && !(await js(`document.getElementById('gWait').hidden`)) && /New question needs you/.test(await js(`document.getElementById('gWho').textContent`)), 'a new question pauses the game and says who needs you');
  await js(`document.getElementById('gAnswer').click()`); await new Promise(r => setTimeout(r, 200));
  check(!(await js('window.FleetGames.state().open')) && (await js('location.hash')) === '#newq/reply', 'Answer now closes the games and opens Reply');
  await js(`location.hash = ''`); await js(`window.__push(${JSON.stringify(payload)})`); await new Promise(r => setTimeout(r, 150));

  check(errors.length === 0, 'no errors in the main window: ' + errors.join(' | '));

  const o = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: false, sandbox: false } });
  const oerr = [];
  o.webContents.on('console-message', (e) => { const lvl = e.level ?? e; if (lvl === 'error' || lvl === 3) oerr.push(e.message); });
  await o.loadFile(path.join(R, 'options.html')); await new Promise(r => setTimeout(r, 500));
  check((await o.webContents.executeJavaScript('document.getElementById("quietFrom").value')) === '21:00', 'Options fills in the quiet hours');
  check(oerr.length === 0, 'no errors in Options: ' + oerr.join(' | '));
}
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(run).then(() => { console.log(`window: ${passes} passed, ${failures} failed`); app.exit(failures ? 1 : 0); },
  e => { console.error(e); app.exit(1); });
