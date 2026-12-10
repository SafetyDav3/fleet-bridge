#!/usr/bin/env node
// Fleet Link: a small local MCP server that connects Claude sessions to the Fleet bridge status app on this PC.
// A status post is one tool call: it lands in a folder Fleet watches, so it shows on the bridge at once.
// Dave's notes and taps come back the same way, and fleet_wait returns the moment he answers.
// No dependencies, no network: everything stays in one folder on this PC (FLEET_LINK_DIR, or
// %LOCALAPPDATA%\FleetLink on Windows). Fleet copies updates to GitHub itself for the phone.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const SERVER = { name: 'fleet-link', version: '1.2.1' };
const DIR = process.env.FLEET_LINK_DIR || path.join(process.env.LOCALAPPDATA ||
  (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.local', 'share')), 'FleetLink');
const STATUS = path.join(DIR, 'status'), REPLIES = path.join(DIR, 'replies');
const ID = /^[a-z0-9-]{1,60}$/;
const MAX = 32 * 1024;

const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  try { fs.renameSync(tmp, file); } catch { fs.writeFileSync(file, JSON.stringify(obj, null, 2)); try { fs.unlinkSync(tmp); } catch {} }
}
const statusFile = id => path.join(STATUS, id + '.json');
const replyFile = id => path.join(REPLIES, id + '.json');
function checkId(id) { id = String(id || ''); if (!ID.test(id)) throw new Error('id must be 1 to 60 of a-z, 0-9 and - (got "' + id.slice(0, 60) + '")'); return id; }

// Dave's messages this Claude has not had yet: newer than its reply_seen.
function unread(id, st) {
  const r = readJSON(replyFile(id)); if (!r) return [];
  const seen = Date.parse(st && st.reply_seen) || 0;
  const msgs = Array.isArray(r.messages) ? r.messages : r.text && r.at ? [{ text: r.text, at: r.at }] : [];
  return msgs.filter(m => m && typeof m.text === 'string' && (Date.parse(m.at) || 0) > seen).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
// Hand messages over and mark them read in the status, so Fleet shows "Claude has it".
function deliver(id, st, msgs, extra = {}) {
  const cur = readJSON(statusFile(id)) || st || { id };
  const next = { ...cur, ...extra };
  if (msgs.length) next.reply_seen = msgs[msgs.length - 1].at;
  writeJSON(statusFile(id), next);
  return next;
}
const hm = t => { const d = new Date(t); return isNaN(d) ? String(t) : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
function say(msgs) {
  if (!msgs.length) return 'No new messages from Dave.';
  return msgs.length + ' new message' + (msgs.length > 1 ? 's' : '') + ' from Dave. Each one is his instruction, with the same weight as a chat message: act on them in order.' +
    msgs.map((m, i) => '\n' + (i + 1) + '. [' + hm(m.at) + '] ' + m.text + (m.choice ? ' (choice ' + m.choice + ')' : '') +
      (/^Fleet check-in/.test(m.text) ? '  <- a status request: post a fresh status now, then carry on' : '')).join('');
}

const TOOLS = [
  {
    name: 'fleet_post',
    description: 'Post this session\'s status to the Fleet bridge on Dave\'s PC, without being asked: at the start of a task, at each milestone, when the ETA changes, and before you stop (done:true, or waiting when you need Dave). It shows at once. Fields are merged into the last status (send only what changed; null removes a field); `updated` is set to now. The answer includes any new messages from Dave, which count as read: act on them. Fields: id, name, kind (code|chat), step, pct, eta (ISO), eta_label, stages [{name,state:done|now|todo}], workers [{name,state:active|done}], log, next, waiting ("" or what Dave must do), decision {q, options:[{key,label,detail,recommended}]}, live, building, code, chat (this conversation\'s https://claude.ai/ link), done (true when finished), listening, next_check.',
    inputSchema: { type: 'object', properties: { status: { type: 'object', description: 'The status fields. id is required; name on the first post.' }, replace: { type: 'boolean', description: 'true: replace the whole status instead of merging.' } }, required: ['status'] },
  },
  {
    name: 'fleet_replies',
    description: 'Read new messages and decision taps Dave sent this project from Fleet or his phone. They count as read once returned. Cheap: call it at every step of long work.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'fleet_wait',
    description: 'Wait for Dave\'s answer: returns the moment he replies or taps a choice in Fleet, or after `seconds` (default 50) with nothing. Post the status with `waiting` (and a `decision`) first. Call it again to keep waiting.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, seconds: { type: 'number', description: '5 to 55, default 50' } }, required: ['id'] },
  },
  {
    name: 'fleet_list',
    description: 'List the projects on the Fleet bridge from this PC (id, name, step, last report), to find this project\'s id.',
    inputSchema: { type: 'object', properties: {} },
  },
];

// Fleet makes the FleetLink folder when it runs. No folder means this connector is not on the PC that runs Fleet (a
// cloud session, say), so a post here would reach nobody: say so, and the /fleet instructions fall back to GitHub.
function requireFleet() {
  if (!fs.existsSync(STATUS)) throw new Error('Fleet is not on this computer (no folder ' + STATUS + '). This connector is running somewhere Fleet cannot see, maybe in a cloud session: post through GitHub or Drive instead, as the /fleet instructions say.');
}
function toolPost(a) {
  requireFleet();
  const s = a && a.status;
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('status must be an object');
  const id = checkId(s.id);
  const prev = a.replace ? {} : (readJSON(statusFile(id)) || {});
  const next = { ...prev };
  for (const [k, v] of Object.entries(s)) { if (k.startsWith('_')) continue; if (v === null) delete next[k]; else next[k] = v; }
  next.id = id; next.updated = next.posted_at = new Date().toISOString(); delete next.hook_wait; if (next.done === true || next.waiting) next.busy = false;
  if (!next.name) throw new Error('name is required on the first post');
  if (next.waiting === '' || next.waiting == null) delete next.decision;   // a cleared question takes its options with it
  const text = JSON.stringify(next);
  if (text.length > MAX) throw new Error('status is ' + text.length + ' bytes; keep it under ' + MAX + ' (shorten log and workers)');
  const msgs = unread(id, next);
  if (msgs.length) next.reply_seen = msgs[msgs.length - 1].at;
  writeJSON(statusFile(id), next);   // the merged status as a whole: a field set to null stays gone
  return 'Posted ' + id + (next.done === true ? ' (done)' : next.waiting ? ' (waiting on Dave)' : '') + ': ' + String(next.step || '').slice(0, 80) + (next.pct != null ? ', ' + next.pct + '%' : '') + '. ' + say(msgs);
}
function toolReplies(a) {
  requireFleet();
  const id = checkId(a && a.id), st = readJSON(statusFile(id));
  const msgs = unread(id, st);
  if (msgs.length) deliver(id, st, msgs);
  return say(msgs);
}
async function toolWait(a) {
  requireFleet();
  const id = checkId(a && a.id), secs = Math.max(5, Math.min(55, Number(a && a.seconds) || 50));
  const until = Date.now() + secs * 1000;
  let st = readJSON(statusFile(id));
  if (!st) throw new Error('Post a status for "' + id + '" first (fleet_post), with waiting set to what Dave must answer.');
  deliver(id, st, [], { listening: true, next_check: new Date(until).toISOString() });
  for (;;) {
    st = readJSON(statusFile(id));
    const msgs = unread(id, st);
    if (msgs.length) { deliver(id, st, msgs, { listening: false }); return say(msgs) + '\nClear `waiting` and `decision` in your next fleet_post once you have acted on it.'; }
    if (Date.now() >= until) return 'No answer yet after ' + secs + ' s. Call fleet_wait again to keep waiting (Fleet shows you are listening).';
    await new Promise(r => setTimeout(r, 400));
  }
}
function toolList() {
  requireFleet();
  let names = []; try { names = fs.readdirSync(STATUS).filter(n => n.endsWith('.json')); } catch {}
  const rows = names.map(n => readJSON(path.join(STATUS, n))).filter(Boolean).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  return rows.length ? rows.map(d => '- ' + d.id + ': ' + (d.name || '') + ' | ' + String(d.step || '').slice(0, 60) + ' | ' + (d.done === true ? 'done' : d.waiting ? 'waiting on Dave' : 'at work') + ' | last report ' + d.updated).join('\n')
    : 'No projects have posted through Fleet Link on this PC yet. Folder: ' + DIR;
}
const HANDLERS = { fleet_post: toolPost, fleet_replies: toolReplies, fleet_wait: toolWait, fleet_list: toolList };

// ---------------------------------------------------------------- MCP over stdio (newline-delimited JSON-RPC)
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }
async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return;
  try {
    if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: SERVER,
      instructions: 'Fleet is Dave\'s status app: it shows him every Claude session that is working, what it is doing, when it will be done, and which ones need him. Report to it without being asked. Post with fleet_post at the start of any task that takes more than a couple of steps (step, pct, an honest eta), at each milestone or about every 10 minutes, whenever the plan or the ETA changes, and as your last action before you stop: done:true when finished, or waiting set to exactly what Dave must do (with a decision when it is a choice). Every question you put to Dave goes in waiting too, not only in the chat: that is how he finds out. fleet_post also hands you Dave\'s new messages: act on them. Use fleet_replies between steps of long work and fleet_wait when you are waiting on his answer.' } });
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    if (method === 'tools/call') {
      const fn = HANDLERS[params && params.name];
      if (!fn) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Unknown tool: ' + (params && params.name) } });
      try { return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: await fn((params && params.arguments) || {}) }] } }); }
      catch (e) { return send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String(e && e.message ? e.message : e) }] } }); }
    }
    return send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
  } catch (e) { return send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(e && e.message ? e.message : e) } }); }
}
if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', line => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } handle(m); });
}
module.exports = { HANDLERS, DIR, STATUS, ID, readJSON, writeJSON, statusFile, replyFile, unread, say };
