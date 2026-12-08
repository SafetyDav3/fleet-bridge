#!/usr/bin/env node
// Fleet Link's automatic reports for Claude Code sessions on this PC. Claude Code runs this on its own at four moments,
// so Fleet knows what a session is doing even when Claude forgets to say:
//   UserPromptSubmit  Dave sent something: the session is working (and any question it had is answered).
//                     Claude is told its Fleet id and handed Dave's unread Fleet messages.
//   PostToolUse       mid-work: Dave's new messages and check-ins are handed over, and after 10 quiet minutes
//                     Claude is reminded to post. A permission Dave just granted clears the alert.
//   Notification      Claude Code is asking Dave something (a permission, a yes, his input): Fleet goes red now.
//   Stop              the turn is over: Claude must have posted done or waiting; if it did not, it is asked once,
//                     and if it still does not, Fleet shows "Your turn" with the last thing Claude said.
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
      map[sid] = { id: cid, at: iso() }; save();
    }
    return null;
  }
  if (!id) { id = slug(path.basename(cwd)); map[sid] = { id, at: iso() }; save(); }
  const file = L.statusFile(id);
  let st = L.readJSON(file);
  const fresh = !st;
  if (!st) st = { id, name: nice(path.basename(cwd)), kind: 'code', hook_made: true };
  const out = ctx => ctx ? { hookSpecificOutput: { hookEventName: ev, additionalContext: ctx } } : null;
  const take = () => { const msgs = L.unread(id, st); if (msgs.length) st.reply_seen = msgs[msgs.length - 1].at; return msgs; };

  if (ev === 'UserPromptSubmit') {
    const posted = ago(st.posted_at) < 2;
    st = { ...st, updated: iso(), turn_at: iso(), busy: true, hook_tools: 0, nudged_at: null };
    delete st.done; delete st.waiting; delete st.decision; delete st.hook_wait;
    if (!posted && input.prompt) st.step = 'Working on: ' + cut(input.prompt, 90);
    const msgs = take(); L.writeJSON(file, st);
    return out('Fleet (Dave\'s status app) shows this session as "' + st.name + '" (id ' + id + '). Report to it without being asked, with fleet_post and id "' + id + '": ' +
      'at the start of this work (step, pct, an honest eta), at each milestone, and as your last action before you stop (done:true when finished, or waiting set to exactly what Dave must do, with a decision when it is a choice). ' +
      'Put every question for Dave in waiting too, not only in the chat.' + (msgs.length ? '\n' + L.say(msgs) : ''));
  }
  if (ev === 'PostToolUse') {
    if (fresh) return null;
    let ctx = '';
    st.hook_tools = (st.hook_tools || 0) + 1;
    if (st.hook_wait) { delete st.waiting; delete st.decision; delete st.hook_wait; st.busy = true; st.updated = iso(); }   // the permission was granted
    const msgs = take();
    if (msgs.length) ctx = L.say(msgs);
    else if (st.busy && ago(st.posted_at || st.turn_at) > QUIET_MIN && ago(st.nudged_at) > QUIET_MIN) {
      st.nudged_at = iso();
      ctx = 'Fleet: no status from you in ' + Math.round(ago(st.posted_at || st.turn_at)) + ' minutes. Post fleet_post (id "' + id + '") now: what you are on, pct, and an honest eta.';
    }
    L.writeJSON(file, st);
    return out(ctx);
  }
  if (ev === 'Notification') {
    const msg = cut(String(input.message || 'Claude needs you').replace(/^Claude\s+/, ''), 140);
    if (st.waiting && !st.hook_wait) return null;                  // Claude already said what it needs
    st = { ...st, waiting: msg.charAt(0).toUpperCase() + msg.slice(1), hook_wait: true, busy: false, updated: iso() };
    delete st.done;
    L.writeJSON(file, st);
    return null;
  }
  if (ev === 'Stop') {
    const postedThisTurn = Date.parse(st.posted_at || 0) >= Date.parse(st.turn_at || 0) && !!st.posted_at;
    if (!postedThisTurn && (st.hook_tools || 0) > 0 && !input.stop_hook_active)
      return { decision: 'block', reason: 'Before you stop: post this session\'s status to Fleet with fleet_post (id "' + id + '"): done:true if the work is finished, or waiting set to exactly what Dave must do next (with a decision if it is a choice), and an honest eta. Then stop.' };
    st.busy = false;
    if (st.done !== true && !st.waiting) { st.waiting = 'Your turn: ' + (cut(lastSaid(input.transcript_path), 140) || 'it finished and is waiting for you'); st.hook_wait = true; st.updated = iso(); }
    L.writeJSON(file, st);
    return null;
  }
  return null;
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
module.exports = { beat, lastSaid };
