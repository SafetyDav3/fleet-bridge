// A stand-in for api.github.com for the phone app tests: a status repo kept in memory in the page. It answers only
// the calls the app makes, checks the token, and records every reply the app writes.
const now = Date.now(), iso = m => new Date(now - m * 60000).toISOString(), fut = m => new Date(now + m * 60000).toISOString();
const TOKEN = 'github_pat_' + 'x'.repeat(30);
const files = {
  'status/pick.json': { id: 'pick', name: 'Table designer', step: 'Pick the explode style', pct: 40, waiting: 'Choose the explode style', updated: iso(3), listening: true, next_check: fut(2),
    chat: 'https://claude.ai/code/session_demo', decision: { q: 'Which explode style?', options: [{ key: 'A', label: 'Slider', detail: 'Drag to pull the bench apart', recommended: true }, { key: 'B', label: 'Button', detail: 'One tap: together or apart' }, { key: 'C', label: 'Both' }] } },
  'status/bench.json': { id: 'bench', name: 'Bench designer', step: 'Testing the share link on phones', pct: 62, eta: fut(35), updated: iso(2), log: 'Share works on desktop.', stages: [{ name: 'Build', state: 'done' }, { name: 'Test', state: 'now' }] },
  'status/quote.json': { id: 'quote', name: 'Shop quote', step: 'Drafting', pct: 30, updated: iso(70) },
  'status/xss.json': { id: 'xss', name: '<img src=x onerror="window.__x=1">Evil', step: '<script>window.__x=2</script>', waiting: '"><svg onload=window.__x=3>', updated: iso(1),
    decision: { q: '<b onmouseover=window.__x=4>q</b>', options: [{ label: '<img src=x onerror=window.__x=5>' }, { label: 'two' }] }, chat: 'javascript:alert(1)' },
  'status/done.json': { id: 'done', name: 'Lean deck', step: 'Done', done: true, pct: 100, updated: iso(5) },
};
const store = {};
const sha = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return 'sha' + (h >>> 0).toString(16); };
for (const [k, v] of Object.entries(files)) { const t = JSON.stringify(v); store[k] = { text: t, sha: sha(t) }; }
window.__gh = { store, calls: [], refuse: false, TOKEN };
const resp = (status, body, raw) => new Response(raw != null ? raw : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))), unb64 = b => new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)));
window.fetch = async (url, o = {}) => {
  url = String(url); window.__gh.calls.push((o.method || 'GET') + ' ' + url);
  const m = url.match(/^https:\/\/api\.github\.com\/repos\/me\/status\/contents\/([^?]*)/);
  if (!m) return resp(404, { message: 'Not Found' });
  if (window.__gh.refuse || (o.headers || {}).Authorization !== 'Bearer ' + TOKEN) return resp(401, { message: 'Bad credentials' });
  const p = decodeURIComponent(m[1]), method = o.method || 'GET';
  if (p === 'status') return resp(200, Object.keys(store).filter(k => /^status\//.test(k)).map(k => ({ name: k.slice(7), sha: store[k].sha })));
  if (method === 'GET') { if (!store[p]) return resp(404, {}); return /raw/.test(o.headers.Accept) ? resp(200, null, store[p].text) : resp(200, { sha: store[p].sha, content: b64(store[p].text) }); }
  if (method === 'PUT') { const b = JSON.parse(o.body); if (store[p] && b.sha !== store[p].sha) return resp(409, {}); const t = unb64(b.content); store[p] = { text: t, sha: sha(t) }; return resp(200, {}); }
  return resp(404, {});
};
