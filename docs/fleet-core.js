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

  return { cleanDecision, choiceText, replyRecord, toBase64, fromBase64 };
});
