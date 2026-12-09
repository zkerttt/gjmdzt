// 全量同步：上传本地文件 + 删除线上多余文件
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.argv[2];
const REPO  = process.argv[3] || 'gjmdzt';
const USER  = 'zkerttt';
const SRC   = path.join(import.meta.dirname, '_deploy');

// 线上要保留的文件白名单（其余全部删除）
const KEEP = new Set([
  '.nojekyll', 'index.html', 'robots.txt', 'gallery-data.js',
]);

const H = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'gjmdzt-sync',
};

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { ok: r.ok, status: r.status, body };
}

const me = await api('https://api.github.com/user');
if (!me.ok || me.body.login?.toLowerCase() !== USER) {
  console.error('TOKEN_INVALID', me.status); process.exit(2);
}
console.log('TOKEN_USER:', me.body.login);

// 1. 上传本地文件
const files = fs.readdirSync(SRC, { withFileTypes: true }).filter(d => d.isFile()).map(d => d.name);
const justUploaded = new Set(files);
for (const name of files) {
  const buf = fs.readFileSync(path.join(SRC, name));
  const ex = await api(`https://api.github.com/repos/${USER}/${REPO}/contents/${encodeURIComponent(name)}`);
  const sha = ex.ok ? ex.body?.sha : undefined;
  const w = await api(`https://api.github.com/repos/${USER}/${REPO}/contents/${encodeURIComponent(name)}`, {
    method: 'PUT',
    body: JSON.stringify({ message: `update ${name}`, content: buf.toString('base64'), ...(sha ? { sha } : {}) }),
  });
  console.log(`${w.ok ? 'UP  ' : 'FAIL'} ${name} (${buf.length}B)${w.ok ? '' : ' ' + w.status}`);
}

// 2. 删除线上多余文件（保留 KEEP 白名单 + 刚上传的文件）
const remote = await api(`https://api.github.com/repos/${USER}/${REPO}/contents/`);
if (remote.ok && Array.isArray(remote.body)) {
  for (const item of remote.body) {
    if (item.type !== 'file') continue;
    if (KEEP.has(item.name)) continue;
    if (justUploaded.has(item.name)) continue;
    const d = await api(`https://api.github.com/repos/${USER}/${REPO}/contents/${encodeURIComponent(item.name)}`, {
      method: 'DELETE',
      body: JSON.stringify({ message: `remove ${item.name}`, sha: item.sha }),
    });
    console.log(`${d.ok ? 'DEL ' : 'FAIL'} ${item.name}${d.ok ? '' : ' ' + d.status}`);
  }
}

console.log('SYNC_DONE');
