// Tick storage + best-effort mirror into the watched_anime_movies repo.
const ROWS = require('./rows.js');

const BASE = process.env.KV_REST_API_URL;
const TOKEN = process.env.KV_REST_API_TOKEN;
const GH = process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPO || 'Jaiadithya71/watched_anime_movies';
const OWNER_PID = process.env.OWNER_PID || '2s3v075k586l6f0u6j2u';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const XML_PATH = 'watched_anime_list.xml';
const README_PATH = 'README.md';

const PREFIX = 'sequelfeed:v1:';
const REPO_PREFIX = 'sequelfeed:repo:v1:';
const ID_RE = /^[a-z0-9]{16,40}$/;
const ROW_RE = /^([cu]\d{3}|m\d{1,7})$/;
const ORDER = ['Completed', 'Watching', 'On-Hold', 'Dropped', 'Plan to Watch'];

// ---------- KV ----------
async function kvGet(key) {
  const r = await fetch(BASE + '/get/' + key, { headers: { Authorization: 'Bearer ' + TOKEN }, cache: 'no-store' });
  const j = await r.json();
  return j && typeof j.result === 'string' && j.result ? j.result : null;
}
async function kvSet(key, value) {
  const r = await fetch(BASE + '/set/' + key, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'text/plain' },
    body: value
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j && j.error)) throw new Error('kv write failed');
}

// ---------- GitHub ----------
async function gh(path, opts = {}) {
  const r = await fetch('https://api.github.com' + path, {
    method: opts.method || 'GET',
    body: opts.body,
    headers: {
      Authorization: 'Bearer ' + GH,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'sequel-feed-sync',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    },
    cache: 'no-store'
  });
  if (!r.ok) throw new Error('github ' + r.status + ' ' + path);
  return r.json();
}
async function readFile(path) {
  const j = await gh('/repos/' + REPO + '/contents/' + path + '?ref=' + BRANCH);
  return { sha: j.sha, text: Buffer.from(j.content, 'base64').toString('utf8') };
}
async function commitFiles(files, message) {
  const ref = await gh('/repos/' + REPO + '/git/ref/heads/' + BRANCH);
  const head = ref.object.sha;
  const headCommit = await gh('/repos/' + REPO + '/git/commits/' + head);
  const tree = [];
  for (const f of files) {
    const blob = await gh('/repos/' + REPO + '/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: f.text, encoding: 'utf-8' })
    });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await gh('/repos/' + REPO + '/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: headCommit.tree.sha, tree })
  });
  const newCommit = await gh('/repos/' + REPO + '/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message, tree: newTree.sha, parents: [head] })
  });
  await gh('/repos/' + REPO + '/git/refs/heads/' + BRANCH, {
    method: 'PATCH',
    body: JSON.stringify({ sha: newCommit.sha })
  });
  return newCommit.sha;
}

const FMT = require('./format.js');
const { parseXml, addEntry, removeEntry, setStatus, parseOrders, parseExtras, genReadme } = FMT;

// ---------- repo sync ----------
function malToTitle() {
  const map = new Map();
  for (const k of Object.keys(ROWS)) {
    const [mal, title] = ROWS[k];
    if (mal) map.set(String(mal), title);
  }
  return map;
}
async function syncRepo(pid, ticks) {
  if (!GH) return 'off';
  const titles = malToTitle();
  const stateRaw = await kvGet(REPO_PREFIX + pid);
  let managed = [], restatused = {};
  try {
    const st = stateRaw ? JSON.parse(stateRaw) : {};
    managed = (st.added || []).map(String);
    restatused = st.restatused || {};
  } catch (e) { managed = []; restatused = {}; }

  const xmlFile = await readFile(XML_PATH);
  const mdFile = await readFile(README_PATH);
  let xml = xmlFile.text;
  const md = mdFile.text;

  const entries = parseXml(xml);
  const statusById = new Map(entries.map(e => [e.id, e.status]));
  const have = new Set(entries.map(e => e.id));
  const ticked = new Set();      // continuations ticked on the site
  const tickedMal = new Set();   // list entries ticked as m<mal>
  for (const id of Object.keys(ticks)) {
    if (/^m\d+$/.test(id)) { tickedMal.add(id.slice(1)); continue; }
    const row = ROWS[id];
    if (row && row[0]) ticked.add(String(row[0]));
  }
  const toAdd = [...ticked].filter(m => !have.has(m) && titles.has(m));
  const toStatus = [...ticked].filter(m => have.has(m) && statusById.get(m) !== 'Completed');
  const toRemove = managed.filter(m => have.has(m) && !ticked.has(m));
  const malDone = [...tickedMal].filter(m => have.has(m) && statusById.get(m) !== 'Completed');
  const malBack = Object.keys(restatused).filter(m => !tickedMal.has(m) && have.has(m) && statusById.get(m) === 'Completed');
  if (!toAdd.length && !toStatus.length && !toRemove.length && !malDone.length && !malBack.length) return 'ok';

  for (const m of toAdd) xml = addEntry(xml, m, titles.get(m));
  for (const m of toStatus) xml = setStatus(xml, m, 'Completed');
  for (const m of malDone) { restatused[m] = statusById.get(m); xml = setStatus(xml, m, 'Completed'); }
  for (const m of malBack) { xml = setStatus(xml, m, restatused[m]); delete restatused[m]; }
  for (const m of toRemove) xml = removeEntry(xml, m);

  const readme = genReadme(parseXml(xml), parseOrders(md), parseExtras(md));
  const parts = [];
  if (toAdd.length) parts.push('add ' + toAdd.length);
  if (toStatus.length) parts.push('mark completed ' + toStatus.length);
  if (malDone.length) parts.push('completed ' + malDone.length + ' from your list');
  if (malBack.length) parts.push('restore ' + malBack.length);
  if (toRemove.length) parts.push('remove ' + toRemove.length);
  await commitFiles(
    [{ path: XML_PATH, text: xml }, { path: README_PATH, text: readme }],
    'Sequel feed: ' + parts.join(', ') + ' (ticked on the site)'
  );
  const nextManaged = managed.filter(m => !toRemove.includes(m)).concat(toAdd.filter(m => !managed.includes(m)));
  await kvSet(REPO_PREFIX + pid, JSON.stringify({ added: nextManaged, restatused, at: new Date().toISOString() }));
  return 'pushed';
}

// ---------- handler ----------
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pid = (req.query && req.query.pid) || (req.body && req.body.pid) || '';
  if (!ID_RE.test(String(pid))) { res.status(400).json({ error: 'bad_id' }); return; }
  if (!BASE || !TOKEN) { res.status(503).json({ error: 'store_not_configured' }); return; }

  try {
    if (req.method === 'GET') {
      const raw = await kvGet(PREFIX + pid);
      let ticks = null;
      if (raw) { try { ticks = JSON.parse(raw); } catch (e) { ticks = null; } }
      res.status(200).json({ ticks: ticks && typeof ticks === 'object' ? ticks : null, repo: !!GH && pid === OWNER_PID, repoMode: !GH ? 'off' : (pid === OWNER_PID ? 'on' : 'owner_only') });
      return;
    }
    if (req.method === 'POST') {
      const incoming = (req.body && req.body.ticks) || {};
      const clean = {};
      let n = 0;
      for (const k of Object.keys(incoming)) {
        if (ROW_RE.test(k) && n < 400) { clean[k] = true; n++; }
      }
      const prevRaw = await kvGet(PREFIX + pid);
      await kvSet(PREFIX + pid, JSON.stringify(clean));   // tick is saved first, always

      let repo = 'off';
      const changed = (prevRaw || '') !== JSON.stringify(clean);
      if (!GH) {
        repo = 'off';
      } else if (pid !== OWNER_PID) {
        repo = 'skipped';            // only the owner profile may write to the repo
      } else if (changed) {
        try { repo = await syncRepo(pid, clean); } catch (e) { repo = 'failed'; }
      } else {
        repo = 'ok';
      }
      res.status(200).json({ ok: true, count: Object.keys(clean).length, repo });
      return;
    }
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) {
    res.status(502).json({ error: 'store_unavailable' });
  }
};

