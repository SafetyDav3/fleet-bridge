// Fleet's shared rules, used by the desktop app (main.js and its window) and the phone app (this folder), so the two
// can never disagree about what a decision looks like or how a reply is saved. No dependencies, no DOM.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.FleetCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : typeof v === 'number' ? String(v).slice(0, n) : '');

  // A decision a project's Claude asks you to make:
  //   "decision": { "q": "Which explode style?", "options": [{ "key": "A", "label": "Slider", "detail": "Drag to pull apart",
  //                 "recommended": true }, { "key": "B", "label": "Button" }], "other": true }
  // Returns a clean copy (2 to 6 options, short words, unique keys) or null when it is not a usable decision.
  function cleanDecision(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.options)) return null;
    const seen = new Set(), options = [];
    d.options.forEach((o, i) => {
      if (!o || typeof o !== 'object' || options.length >= 6) return;
      const label = str(o.label, 80); if (!label) return;
      const key = (str(o.key, 12) || String.fromCharCode(65 + i)).replace(/[^\w .-]/g, '');
      if (!key || seen.has(key)) return;
      seen.add(key);
      options.push({ key, label, detail: str(o.detail, 240), recommended: o.recommended === true });
    });
    if (options.length < 2) return null;
    return { q: str(d.q || d.question, 300), options, other: d.other !== false };
  }
  const choiceText = o => o.key + ': ' + o.label;

  // Every reply Claude has not read yet is kept, oldest first: a second reply sent before the next check-in must not
  // replace the first. `text` holds them all (so a Claude that reads only `text` still gets everything), `at` is the
  // newest, and `messages` lists them one by one, with `choice` when the message was a tap on a decision. Read ones
  // (at or before the project's `reply_seen`) are dropped.
  function replyRecord(prev, p, msg, from) {
    const seen = Date.parse(p && p.reply_seen) || 0;
    const old = prev && Array.isArray(prev.messages) ? prev.messages : prev && typeof prev.text === 'string' && prev.at ? [{ text: prev.text, at: prev.at }] : [];
    const tidy = m => ({ text: String(m.text), at: String(m.at), ...(m.choice ? { choice: String(m.choice) } : {}) });
    const keep = old.filter(m => m && typeof m.text === 'string' && Date.parse(m.at) > seen && !(m.at === msg.at && m.text === msg.text));
    const messages = [...keep, msg].slice(-20).map(tidy);
    const text = messages.length === 1 ? messages[0].text : messages.map(m => m.text).join('\n\n');
    return { id: p.id, text, at: msg.at, from: from || 'Fleet', messages };
  }

  // A reply file's text, encoded for GitHub's contents API (base64 of UTF-8), in Node and in a browser.
  const toBase64 = s => (typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64') : btoa(String.fromCharCode(...new TextEncoder().encode(s))));
  const fromBase64 = b => (typeof Buffer !== 'undefined' ? Buffer.from(b, 'base64').toString('utf8') : new TextDecoder().decode(Uint8Array.from(atob(String(b).replace(/\s/g, '')), c => c.charCodeAt(0))));

  // ---------- ETAs you can trust ----------
  // Every project's Claude gives ETAs. Fleet keeps a book of what each one promised and when the work really finished,
  // and learns how far off it usually is. A "job" runs from the first ETA given for a target (its `building`, or its
  // `eta_label`) to the report where that target goes live (`live` becomes it) or the project is done. A change of
  // target before then is a change of plan, not a finish, so it is not counted. For each ETA given during a job:
  // ratio = (real finish - when it was given) / (ETA - when it was given). The job's ratio is the median of those.
  // book = { open: { id: { key, start, promises: [[t, eta], ...] } }, done: [{ id, key, start, end, ratio, n }] }
  const tms = v => { const t = Date.parse(v); return isNaN(t) ? 0 : t; };
  const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };
  const quantile = (a, q) => { const b = [...a].sort((x, y) => x - y); if (!b.length) return NaN; const i = (b.length - 1) * q, lo = Math.floor(i); return b[lo] + (b[Math.min(lo + 1, b.length - 1)] - b[lo]) * (i - lo); };
  const target = p => String(p.building || p.eta_label || '').slice(0, 80);
  function etaNewBook() { return { open: {}, done: [] }; }
  // Feed one new report. Returns the finished job when this report finished one.
  function etaTrack(book, p) {
    if (!book || !p || !p.id) return null;
    book.open = book.open || {}; book.done = book.done || [];
    const t = tms(p.updated); if (!t) return null;
    const cur = book.open[p.id], key = target(p), eta = tms(p.eta);
    let finished = null;
    if (cur && (p.done === true || (cur.key && String(p.live || '') === cur.key))) {
      const rs = cur.promises.filter(([g, e]) => e - g >= 5 * 60000 && t - g >= 10 * 60000).map(([g, e]) => (t - g) / (e - g));
      if (rs.length) {
        const ratio = Math.min(20, Math.max(0.05, median(rs)));
        finished = { id: p.id, key: cur.key, start: cur.start, end: t, ratio: Math.round(ratio * 1000) / 1000, n: rs.length, promised: cur.promises[0][1] - cur.promises[0][0], took: t - cur.promises[0][0] };
        if (!book.done.some(d => d.id === finished.id && d.end === finished.end)) book.done.push(finished);
        if (book.done.length > 400) book.done.splice(0, book.done.length - 400);
      }
      delete book.open[p.id];
      if (p.done === true) return finished;
    } else if (cur && key && key !== cur.key) delete book.open[p.id];   // the plan changed: start over
    if (eta && p.done !== true) {
      const o = book.open[p.id] || (book.open[p.id] = { key, start: t, promises: [] });
      const last = o.promises[o.promises.length - 1];
      if (!last || last[1] !== eta) o.promises.push([t, eta]);
      if (o.promises.length > 40) o.promises.splice(1, o.promises.length - 40);
    }
    return finished;
  }
  // How a project's ETAs usually turn out: its own record once it has 3 finished jobs, else the whole fleet's (5+).
  // factor < 1: it finishes early; > 1: late. lo/hi: the middle half of its jobs.
  function etaStats(book, id) {
    const done = (book && book.done) || [];
    const own = done.filter(d => d.id === id).slice(-15), all = done.slice(-60);
    const use = own.length >= 3 ? own : all.length >= 5 ? all : null;
    if (!use) return null;
    const r = use.map(d => d.ratio);
    return { factor: Math.exp(median(r.map(Math.log))), lo: quantile(r, 0.25), hi: quantile(r, 0.75), n: use.length, own: use === own };
  }
  // When the current ETA will likely land, from when it was given. Never earlier than now.
  function etaLikely(stat, given, eta, now) {
    if (!stat || !eta || !given || eta <= given) return null;
    const at = f => Math.max(now || 0, given + (eta - given) * f);
    return { at: at(stat.factor), lo: at(stat.lo), hi: at(stat.hi) };
  }
  // When a job will be done at the pace it is going: from the reports of this run (since its percent last fell), the
  // earliest one at least 3 minutes back with a lower percent. No ETA needed from Claude.
  function etaPace(hist, pct, at) {
    const now = Date.parse(at), p1 = Number(pct);
    if (!now || !(p1 > 0 && p1 < 100) || !Array.isArray(hist)) return null;
    let start = hist.length;
    for (let i = hist.length - 1; i >= 0; i--) { const h = hist[i]; if (!h || h.pct == null) continue; if (h.done || Number(h.pct) > p1) break; start = i; }
    for (let i = start; i < hist.length; i++) {
      const h = hist[i], t = Date.parse(h && h.at), p0 = Number(h && h.pct);
      if (!t || h.pct == null || !(p0 < p1) || now - t < 180000) continue;
      const left = (100 - p1) * (now - t) / (p1 - p0);
      return left > 0 && left < 86400000 ? { at: now + left, from: t, p0, p1 } : null;
    }
    return null;
  }
  // The words for a project's habit, for a person: "usually early", "usually on time", "usually late".
  function etaHabit(stat) {
    if (!stat) return '';
    const f = stat.factor, pct = Math.round(Math.abs(1 - f) * 100);
    return f < 0.85 ? 'usually done early (about ' + pct + '% sooner)' : f > 1.15 ? 'usually runs late (about ' + pct + '% longer)' : 'usually on time';
  }

  return { cleanDecision, choiceText, replyRecord, toBase64, fromBase64, etaNewBook, etaTrack, etaStats, etaLikely, etaHabit, etaPace };
});
