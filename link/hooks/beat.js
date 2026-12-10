#!/usr/bin/env node
// Fleet Link's automatic reports for Claude Code sessions on this PC. Claude Code runs this on its own at four moments,
// so Fleet knows what a session is doing even when Claude forgets to say:
//   UserPromptSubmit  Dave sent something: the session is working (and any question it had is answered).
//                     Claude is told its Fleet id and handed Dave's unread Fleet messages.
//   PostToolUse       mid-work: Dave's new messages and check-ins are handed over, and after 10 quiet minutes
//                     Claude is reminded to post. A permission Dave just granted clears the alert.
//   PreToolUse        remembers the tool about to run, so a permission prompt can say what it is for.
//   Notification      Claude Code needs Dave's permission: Fleet goes red now, with the command it wants to run.
//   Stop              the turn is over: Claude must have posted; if it did not, it is asked once. A turn that ends on
//                     a question shows that question on Fleet; one that ends on a report raises no alert.
// No network, no dependencies: it reads and writes the same folder as the Fleet Link connector. If Fleet is not on
// this computer it does nothing.
'use strict';

const fs = require('fs');
const path = require('path');
const L = require('../server/server.js');

const SESS = path.join(L.DIR, 'sessions.json');
const QUIET_MIN = 10;
const iso = () => new Date().toISOString();
const ago = t => (Date.now() - (Date.parse(t) || 0)) / 60000;
const cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s\S*$/, '') + '…' : t; };
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'claude-code';
const nice = s => String(s || 'Claude Code').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

// The last thing Claude said in this session, from the end of its transcript.
function lastSaid(file) {
  try {
    const size = fs.statSync(file).size, fd = fs.openSync(file, 'r'), n = Math.min(size, 256 * 1024), buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, size - n); fs.closeSync(fd);
    const lines = buf.toString('utf8').split('\n').reverse();
    for (const line of lines) {
      let e; try { e = JSON.parse(line); } catch { continue; }
      const m = e && (e.message || e), content = m && m.content;
      if ((e.type === 'assistant' || m.role === 'assistant') && Array.isArray(content)) { const t = content.filter(c => c && c.type === 'text').map(c => c.text).join(' '); if (t.trim()) return t; }
    }
  } catch {}
  return '';
}

function beat(input) {
  if (!fs.existsSync(L.STATUS)) return null;                        // Fleet is not on this computer
  const ev = input.hook_event_name, sid = String(input.session_id || 'session'), cwd = input.cwd || process.cwd();
  const map = L.readJSON(SESS) || {}, save = () => { const keep = Object.entries(map).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 60); L.writeJSON(SESS, Object.fromEntries(keep)); };
  let id = map[sid] && map[sid].id;

  // Claude posted under its own id: from now on this session is that id, and a placeholder the hooks made goes.
  if (ev === 'PostToolUse' && /fleet_post$/.test(String(input.tool_name || ''))) {
    const cid = input.tool_input && input.tool_input.status && input.tool_input.status.id;
    if (cid && L.ID.test(cid) && cid !== id) {
      if (id) { const old = L.readJSON(L.statusFile(id)); if (old && old.hook_made && !old.posted_at) { try { fs.unlinkSync(L.statusFile(id)); } catch {} } }
      map[sid] = { ...(map[sid] || {}), id: cid, at: iso() }; save();
    }
    return null;
  }
  if (!id) { id = slug(path.basename(cwd)); map[sid] = { id, at: iso() }; }
  // What only the hooks need (turn start, tool count, last reminder, the tool waiting for approval) lives in
  // sessions.json, so the status Fleet shows is only written when something Dave would see changes.
  const ses = map[sid]; ses.at = iso();
  const file = L.statusFile(id);
  let st = L.readJSON(file);
  const fresh = !st;
  if (!st) st = { id, name: nice(path.basename(cwd)), kind: 'code', hook_made: true };
  const out = ctx => ctx ? { hookSpecificOutput: { hookEventName: ev, additionalContext: ctx } } : null;
  const take = () => { const msgs = L.unread(id, st); if (msgs.length) st.reply_seen = msgs[msgs.length - 1].at; return msgs; };
  const done = (write, res) => { save(); if (write) L.writeJSON(file, st); return res || null; };

  if (ev === 'UserPromptSubmit') {
    const prompt = String(input.prompt || '').trim();
    // Claude Code also sends its own notes this way (a background task finished, a slash command ran): those are
    // not Dave, so they neither answer a question nor become the step.
    const system = /^<(task-notification|system-reminder|local-command|command-|bash-|user-prompt-submit-hook)/i.test(prompt);
    ses.turn_at = iso(); ses.tools = 0; ses.nudged_at = null;
    st = { ...st, updated: iso(), busy: true };
    if (!system) { delete st.done; delete st.waiting; delete st.decision; delete st.hook_wait; if (ago(st.posted_at) > 2 && prompt) st.step = 'Working on: ' + cut(prompt, 90); }
    else if (st.hook_wait) { delete st.waiting; delete st.hook_wait; }
    const msgs = take();
    return done(true, out('Fleet (Dave\'s status app) shows this session as "' + st.name + '" (id ' + id + '). Report to it without being asked, with fleet_post and id "' + id + '": ' +
      'at the start of this work (step, pct, an honest eta), at each milestone, and as your last action before you stop (done:true when finished). ' +
      'Set waiting only when you cannot go on without Dave, and word it as the question itself (with a decision when it is a choice); progress notes go in step or log, never in waiting.' + (msgs.length ? '\n' + L.say(msgs) : '')));
  }
  if (ev === 'PreToolUse') {
    // remembered in case Claude Code has to ask Dave before running it
    const ti = input.tool_input || {}, what = ti.command || ti.description || ti.file_path || ti.url || ti.pattern || '';
    ses.pending = { tool: String(input.tool_name || '').replace(/^mcp__.*__/, ''), what: cut(what, 90) };
    return done(false);
  }
  if (ev === 'PostToolUse') {
    if (fresh) return done(false);
    let ctx = '', write = false;
    ses.tools = (ses.tools || 0) + 1; ses.pending = null;
    if (st.hook_wait) { delete st.waiting; delete st.decision; delete st.hook_wait; st.busy = true; st.updated = iso(); write = true; }   // the permission was granted
    const msgs = take();
    if (msgs.length) { ctx = L.say(msgs); write = true; }
    else if (st.busy && ago(st.posted_at || ses.turn_at) > QUIET_MIN && ago(ses.nudged_at) > QUIET_MIN) {
      ses.nudged_at = iso();
      ctx = 'Fleet: no status from you in ' + Math.round(ago(st.posted_at || ses.turn_at)) + ' minutes. Post fleet_post (id "' + id + '") now: what you are on, pct, and an honest eta.';
    }
    return done(write, out(ctx));
  }
  if (ev === 'Notification') {
    const raw = String(input.message || ''), type = String(input.notification_type || '');
    // Only a real request for permission becomes an alert. "Waiting for your input" just means the turn ended: Stop handles that.
    if (!/permission/i.test(raw + ' ' + type)) return done(false);
    if (st.waiting && !st.hook_wait) return done(false);           // Claude already asked through Fleet
    const pd = ses.pending, tool = (pd && pd.tool) || (raw.match(/use (\S+)/) || [])[1] || 'a tool';
    st = { ...st, waiting: 'Allow ' + tool + (pd && pd.what ? ': ' + pd.what : '') + '?', hook_wait: true, busy: false, updated: iso() };
    delete st.done;
    return done(true);
  }
  if (ev === 'Stop') {
    const postedThisTurn = !!st.posted_at && Date.parse(st.posted_at) >= (Date.parse(ses.turn_at) || 0);
    if (!postedThisTurn && (ses.tools || 0) > 0 && !input.stop_hook_active)
      return done(false, { decision: 'block', reason: 'Before you stop: post this session\'s status to Fleet with fleet_post (id "' + id + '"): done:true if the work is finished; otherwise what you are on and an honest eta. Set waiting only if you cannot go on without Dave, worded as the question itself. Then stop.' });
    st.busy = false;
    // A turn that ends on a question is waiting on Dave; one that ends on a report is not, so no alert.
    if (st.done !== true && !st.waiting) { const q = questionIn(lastSaid(input.transcript_path)); if (q) { st.waiting = q; st.hook_wait = true; st.updated = iso(); } }
    return done(true);
  }
  return done(false);
}

// The question at the end of what Claude said, if it ended on one: the last sentence with a question mark, among the
// last three. "Want me to publish the beta?" is a question; "the full test run is still going" is not.
function questionIn(text) {
  const parts = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]/g, '').split(/(?<=[.!?])\s+|\n+/).map(t => t.trim()).filter(Boolean).slice(-3);
  for (let k = parts.length - 1; k >= 0; k--) if (/\?\s*$/.test(parts[k])) return cut(parts[k], 160);
  return '';
}

if (require.main === module) {
  let data = '';
  process.stdin.on('data', d => { data += d; });
  process.stdin.on('end', () => {
    let res = null;
    try { res = beat(JSON.parse(data || '{}')); } catch (e) { process.stderr.write('fleet-link hook: ' + (e && e.message) + '\n'); }
    if (res) process.stdout.write(JSON.stringify(res));
    process.exit(0);                                                  // a hook problem never blocks Claude
  });
}
module.exports = { beat, lastSaid, questionIn };
