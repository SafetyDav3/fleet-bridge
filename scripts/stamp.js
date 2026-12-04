// Writes build.json: version from package.json, build number = commit count, short commit and date.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const run = c => { try { return execSync(c, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const build = run('git rev-list --count HEAD') || 'dev';
const commit = run('git rev-parse --short HEAD');
const info = { version: pkg.version, build, commit, date: new Date().toISOString() };
fs.writeFileSync(path.join(root, 'build.json'), JSON.stringify(info, null, 2) + '\n');
console.log(`Fleet bridge status ${info.version} build ${info.build} (${info.commit})`);
