// 只上传文件到已存在的仓库（不创建仓库），配合细粒度令牌使用
// 用法: node gh-upload.mjs <token> [repoName]
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.argv[2];
const REPO  = process.argv[3] || 'gjmdzt';
const USER  = 'zkerttt';
const SRC   = path.join(import.meta.dirname, '_deploy');

if (!TOKEN) { console.error('缺少 token'); process.exit(1); }

const H = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'gjmdzt-upload',
};

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { ok: r.ok, status: r.status, body };
}

const me = await api('https://api.github.com/user');
if (!me.ok || me.body.login?.toLowerCase() !== USER) {
  console.error('TOKEN_INVALID', me.status, me.body?.login);
  process.exit(2);
}
console.log('TOKEN_USER:', me.body.login);

const repo = await api(`https://api.github.com/repos/${USER}/${REPO}`);
if (!repo.ok) {
  console.error('REPO_NOT_FOUND', repo.status);
  process.exit(3);
}
console.log('REPO:', repo.body.full_name);

const files = fs.readdirSync(SRC, { withFileTypes: true })
  .filter(d => d.isFile())
  .map(d => d.name);

let ok = 0, fail = 0;
for (const name of files) {
  const buf = fs.readFileSync(path.join(SRC, name));
  let sha;
  const ex = await api(`https://api.github.com/repos/${USER}/${REPO}/contents/${encodeURIComponent(name)}`);
  if (ex.ok && ex.body?.sha) sha = ex.body.sha;

  const w = await api(`https://api.github.com/repos/${USER}/${REPO}/contents/${encodeURIComponent(name)}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: `update ${name}`,
      content: buf.toString('base64'),
      ...(sha ? { sha } : {}),
    }),
  });
  if (w.ok) { ok++; console.log(`OK   ${name} (${buf.length}B)`); }
  else { fail++; console.log(`FAIL ${name} ${w.status} ${JSON.stringify(w.body).slice(0, 160)}`); }
}

console.log(`SUMMARY ok=${ok} fail=${fail}`);
console.log('URL:', `https://${USER}.github.io/${REPO}/`);
