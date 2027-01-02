#!/usr/bin/env node
// 检查云函数会不会在重新部署后因为 sax 2.x 崩掉。只读 package.json 和 package-lock.json，不联网。
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[2] || '.');
const SKIP = new Set(['node_modules', '.git', 'miniprogram_npm', 'dist', 'unpackage']);

function findPackages(dir, depth, out) {
  if (fs.existsSync(path.join(dir, 'package.json'))) out.push(dir);
  if (depth >= 6) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !SKIP.has(e.name)) findPackages(path.join(dir, e.name), depth + 1, out);
  }
  return out;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return null; }
}

// 只认写死在 0.x / 1.x 的版本；">=1.4.1" 这类仍会装到 2.x
const pinned = (v) => typeof v === 'string' && /^\s*[\^~=v]?\s*[01]\.[\dx*.]*\s*$/.test(v);

function sources(deps) {
  const found = [];
  const sdk = deps['wx-server-sdk'];
  const major = typeof sdk === 'string' && /^\s*[\^~=v]?\s*(\d+)/.exec(sdk);
  if (major && Number(major[1]) < 4) found.push('wx-server-sdk ' + sdk);
  for (const name of ['xml2js', 'tenpay', 'tcb-admin-node']) if (deps[name]) found.push(name);
  return found;
}

function check(dir) {
  const pkg = readJson(path.join(dir, 'package.json'));
  if (!pkg) return { level: '看不了', text: 'package.json 不是合法的 JSON' };
  const deps = pkg.dependencies || {};
  const lock = readJson(path.join(dir, 'package-lock.json'));
  const locked = lock ? Object.entries(lock.packages || {})
    .filter(([k]) => /(^|\/)node_modules\/sax$/.test(k)).map(([, v]) => String(v.version)) : [];
  const over = (pkg.overrides || {}).sax;
  if (typeof deps.sax === 'string' && typeof over === 'string' && over !== '$sax' && over !== deps.sax) {
    return { level: '有风险', text: 'dependencies 里的 sax 是 "' + deps.sax + '"，overrides 里是 "' + over + '"，写法不一样，npm 8.3 以上会报 EOVERRIDE，装不上依赖。两处写成一样，或删掉 overrides 里的 sax' };
  }
  const from = sources(deps);
  const lockBad = locked.some((v) => !/^[01]\./.test(v));
  if (!from.length && !lockBad) return null;
  if (pinned(deps.sax)) return null;
  const why = from.length ? from.join('、') + ' 会带上不限版本的 sax' : 'package-lock.json 里锁的是 sax ' + locked.join('、');
  if (!lockBad && pinned(over)) {
    return { level: '要确认', text: why + '；只在 overrides 里锁了 sax，npm 8.3 以下会忽略它，建议在 dependencies 里也写上 "sax": "' + over + '"（两处要一字不差）' };
  }
  if (!lockBad && locked.length) {
    return { level: '要确认', text: why + '；锁文件现在锁着 sax ' + locked.join('、') + '，部署时要确认锁文件一起传上去了' };
  }
  return { level: '有风险', text: why };
}

if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error('目录不存在：' + root);
  process.exit(2);
}
const dirs = findPackages(root, 0, []);
if (!dirs.length) {
  console.error('这个目录下没找到 package.json：' + root);
  process.exit(2);
}
let risky = 0;
for (const dir of dirs) {
  const r = check(dir);
  if (!r) continue;
  if (r.level !== '要确认') risky++;
  console.log('[' + r.level + '] ' + (path.relative(root, dir) || '.') + '/package.json\n  ' + r.text);
}
console.log('\n查了 ' + dirs.length + ' 个 package.json，' + (risky ? risky + ' 个要处理。' : '没有发现要处理的。'));
if (risky) console.log('sax 2.x 只在 Node 16 及以下会崩，先到云开发控制台看这些函数的运行环境。改法见 README。');
process.exit(risky ? 1 : 0);
