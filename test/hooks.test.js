// Fleet Link's automatic reports (Claude Code hooks): run: node test/hooks.test.js
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-hooks-')); process.env.FLEET_LINK_DIR = DIR;
const { beat, questionIn } = require('../link/hooks/beat.js'), L = require('../link/server/server.js');
let passed = 0, failed = 0; const check = (ok, what) => { if (ok) passed++; else { failed++; console.log('FAIL: ' + what); } };
const st = id => L.readJSON(L.statusFile(id)), ago = m => new Date(Date.now() - m * 60000).toISOString();
const base = { session_id: 's1', cwd: '/home/dave/woodgrid-source' };

check(beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'hi' }) === null && !fs.existsSync(path.join(DIR, 'status')), 'with Fleet not on this computer the hooks do nothing');
fs.mkdirSync(path.join(DIR, 'status'), { recursive: true }); fs.mkdirSync(path.join(DIR, 'replies'), { recursive: true });

// a prompt: the session shows as working, and Claude is told its id
let r = beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'Add a steel leg kit to the cart page and run the order flow' });
let s = st('woodgrid-source');
check(s && s.busy === true && s.kind === 'code' && s.hook_made && /^Working on: Add a steel leg kit/.test(s.step) && s.name === 'Woodgrid Source', 'a prompt puts a new session on Fleet as working, named after its folder (' + JSON.stringify(s) + ')');
check(r && r.hookSpecificOutput.hookEventName === 'UserPromptSubmit' && /id woodgrid-source/.test(r.hookSpecificOutput.additionalContext) && /without being asked/.test(r.hookSpecificOutput.additionalContext), 'Claude is told its Fleet id and to report without being asked');

// Claude posts under its own id: the session follows it and the placeholder goes
L.HANDLERS.fleet_post({ status: { id: 'woodgrid', name: 'Woodgrid', kind: 'code', step: 'Cart page', pct: 10, eta: ago(-30) } });
beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'mcp__plugin_fleet-link_fleet-link__fleet_post', tool_input: { status: { id: 'woodgrid' } } });
check(!st('woodgrid-source') && L.readJSON(path.join(DIR, 'sessions.json')).s1.id === 'woodgrid', 'when Claude posts under its own id the session follows it and the placeholder card goes');

// Dave writes from Fleet mid-work: the next tool use hands it to Claude
L.writeJSON(L.replyFile('woodgrid'), { id: 'woodgrid', messages: [{ text: 'Fleet check-in: Dave wants a fresh status.', at: new Date(Date.now() + 1000).toISOString() }] });
r = beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash' });
check(r && /Fleet check-in/.test(r.hookSpecificOutput.additionalContext) && st('woodgrid').reply_seen, 'a check-in from Fleet reaches Claude at its next tool use, and Fleet sees it was read');
r = beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash' });
check(r === null, 'and only once');

// asking for permission: Fleet goes red at once, saying what it wants to run; granting it clears that
const before = fs.statSync(L.statusFile('woodgrid')).mtimeMs;
beat({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm run release' } });
check(fs.statSync(L.statusFile('woodgrid')).mtimeMs === before, 'getting ready to run a tool does not touch the status Fleet shows');
beat({ ...base, hook_event_name: 'Notification', message: 'Claude needs your permission to use Bash', notification_type: 'permission_prompt' });
s = st('woodgrid'); check(s.waiting === 'Allow Bash: npm run release?' && s.hook_wait && s.busy === false, 'a permission prompt shows on Fleet as a question saying what it wants to run (' + s.waiting + ')');
beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash' });
s = st('woodgrid'); check(!s.waiting && s.busy === true, 'once Dave allows it, the alert clears and the session is working again');

// a question Claude put in Fleet itself is not overwritten by the idle notice
L.HANDLERS.fleet_post({ status: { id: 'woodgrid', waiting: 'Slider or button?', decision: { q: 'Explode style?', options: [{ key: 'A', label: 'Slider' }, { key: 'B', label: 'Button' }] } } });
beat({ ...base, hook_event_name: 'Notification', message: 'Claude needs your permission to use Edit' });
check(st('woodgrid').waiting === 'Slider or button?' && st('woodgrid').decision, 'a question Claude asked through Fleet stays as it asked it');
L.HANDLERS.fleet_post({ status: { id: 'woodgrid', waiting: null, decision: null } });
beat({ ...base, hook_event_name: 'Notification', message: 'Claude is waiting for your input', notification_type: 'idle_prompt' });
check(!st('woodgrid').waiting, 'Claude Code\'s "waiting for your input" notice is not an alert');
// Claude Code's own notes come in as prompts too: they are not Dave
L.HANDLERS.fleet_post({ status: { id: 'woodgrid', step: 'Full test run', waiting: 'Slider or button?' } });
beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: '<task-notification><task-id>b139wlv64</task-id><status>completed</status></task-notification>' });
s = st('woodgrid'); check(s.step === 'Full test run' && s.waiting === 'Slider or button?', 'a background task finishing neither becomes the step nor answers Claude\'s question (' + s.step + ')');

// quiet for 10 minutes: reminded once
beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'B' });
s = st('woodgrid'); s.posted_at = ago(15); L.writeJSON(L.statusFile('woodgrid'), s); { const m = L.readJSON(path.join(DIR, 'sessions.json')); m.s1.turn_at = ago(12); L.writeJSON(path.join(DIR, 'sessions.json'), m); }
r = beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Edit' });
check(r && /no status from you in 15 minutes/.test(r.hookSpecificOutput.additionalContext), 'ten quiet minutes in, Claude is reminded to post');
check(beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Edit' }) === null, 'and not again straight away');

// the turn ends without a post: Claude is asked once; if it still does not, Fleet says it is Dave's turn
const tr = path.join(DIR, 't.jsonl'); fs.writeFileSync(tr, [JSON.stringify({ type: 'user', message: { role: 'user', content: 'B' } }), JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Done: the explode button is in and every test passes. Want me to publish the beta?' }] } })].join('\n') + '\n');
r = beat({ ...base, hook_event_name: 'Stop', transcript_path: tr });
check(r && r.decision === 'block' && /fleet_post/.test(r.reason), 'a turn that did work but posted nothing is asked to post before it stops');
beat({ ...base, hook_event_name: 'Stop', transcript_path: tr, stop_hook_active: true });
s = st('woodgrid'); check(s.waiting === 'Want me to publish the beta?' && s.busy === false, 'a turn that ends on a question shows that question on Fleet (' + s.waiting + ')');
const tr2 = path.join(DIR, 't2.jsonl'); fs.writeFileSync(tr2, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: "I've recorded it: the app keeps refusing a narrow door with a shelf behind it. The full test run is still going, and once it passes I'll commit." }] } }) + '\n');
beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'keep the refusal' }); beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash' });
beat({ ...base, hook_event_name: 'Stop', transcript_path: tr2, stop_hook_active: true });
s = st('woodgrid'); check(!s.waiting && s.busy === false, 'a turn that ends on a report raises no alert (' + s.waiting + ')');
check(questionIn('Done. Want me to push it? It takes a minute.') === 'Want me to push it?' && questionIn('Tests pass. What next is the beta.') === '' && questionIn('Use `a?b` here. All good.') === '', 'the question is picked out of what Claude said, and only a real one');

// a turn that posts done stops cleanly
beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'publish' });
check(!st('woodgrid').waiting, 'Dave\'s next prompt answers it');
beat({ ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash' });
L.HANDLERS.fleet_post({ status: { id: 'woodgrid', done: true, pct: 100, step: 'Published' } });
r = beat({ ...base, hook_event_name: 'Stop', transcript_path: tr });
s = st('woodgrid'); check(r === null && s.done === true && !s.waiting, 'a turn that posted done stops with no alert');
// a chat turn with no tool use is not held up
beat({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'thanks' });
check(beat({ ...base, hook_event_name: 'Stop', transcript_path: tr }) === null, 'a turn that used no tools is never held up');

// the real command, as Claude Code runs it
const out = cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'link', 'hooks', 'beat.js')], { input: JSON.stringify({ ...base, session_id: 's2', cwd: '/x/gorilla-tables-source', hook_event_name: 'UserPromptSubmit', prompt: 'go' }), env: { ...process.env, FLEET_LINK_DIR: DIR } }).toString();
check(/"additionalContext"/.test(out) && st('gorilla-tables-source'), 'the hook command reads Claude Code\'s JSON on stdin and answers on stdout');
const bad = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'link', 'hooks', 'beat.js')], { input: 'not json', env: { ...process.env, FLEET_LINK_DIR: DIR } });
check(bad.status === 0, 'a hook problem never blocks Claude (exit ' + bad.status + ')');
const hj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'link', 'hooks', 'hooks.json'), 'utf8'));
check(['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop'].every(k => /beat\.js/.test(JSON.stringify(hj.hooks[k]))), 'the plugin registers all five hooks');

console.log('hooks: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
