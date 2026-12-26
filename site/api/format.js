// Pure formatting for watched_anime_list.xml and README.md.
const ORDER = ['Completed', 'Watching', 'On-Hold', 'Dropped', 'Plan to Watch'];

// ---------- watched_anime_list.xml ----------
function unescapeXml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function parseXml(xml) {
  const out = [];
  const re = /<anime>\s*<series_animedb_id>(\d+)<\/series_animedb_id>\s*<series_title>([\s\S]*?)<\/series_title>\s*<my_status>([\s\S]*?)<\/my_status>\s*<update_on_import>(\d+)<\/update_on_import>\s*<\/anime>/g;
  let m;
  while ((m = re.exec(xml))) out.push({ id: m[1], title: unescapeXml(m[2]).trim(), status: m[3].trim() });
  return out;
}
function addEntry(xml, mal, title) {
  const block = '  <anime>\n    <series_animedb_id>' + mal + '</series_animedb_id>\n    <series_title>' +
    escapeXml(title) + '</series_title>\n    <my_status>Completed</my_status>\n    <update_on_import>1</update_on_import>\n  </anime>\n';
  const i = xml.lastIndexOf('</myanimelist>');
  return i < 0 ? xml : xml.slice(0, i) + block + xml.slice(i);
}
function removeEntry(xml, mal) {
  const re = new RegExp('\\n?  <anime>\\s*<series_animedb_id>' + mal + '</series_animedb_id>[\\s\\S]*?</anime>');
  return xml.replace(re, '');
}

// ---------- README.md ----------
function sortKey(t) { return t.toLowerCase().replace(/[-'\u2019\u2018]/g, ''); }
function parseOrders(md) {
  const orders = {};
  let cur = null;
  for (const line of md.split('\n')) {
    const h = /^## (.+) \((\d+)\)$/.exec(line);
    if (h) { cur = h[1]; orders[cur] = []; continue; }
    if (line.startsWith('## ')) { cur = null; continue; }
    if (cur) {
      const r = /^\| \d+ \| \[.*?\]\(https:\/\/myanimelist\.net\/anime\/(\d+)(?:[\/?#][^)]*)?\) \| \d+ \|$/.exec(line);
      if (r) orders[cur].push(r[1]);
    }
  }
  return orders;
}
function orderedRows(rows, prev) {
  const sorted = rows.slice().sort((a, b) => (sortKey(a.title) < sortKey(b.title) ? -1 : sortKey(a.title) > sortKey(b.title) ? 1 : 0));
  if (!prev || !prev.length) return sorted;
  const byId = new Map(sorted.map(e => [e.id, e]));
  const result = [];
  for (const pid of prev) {
    if (byId.has(pid)) { result.push(byId.get(pid)); byId.delete(pid); }
  }
  for (const e of sorted) {
    if (!byId.has(e.id)) continue;
    const k = sortKey(e.title);
    let pos = result.length;
    for (let i = 0; i < result.length; i++) {
      if (sortKey(result[i].title) > k) { pos = i; break; }
    }
    result.splice(pos, 0, e);
    byId.delete(e.id);
  }
  return result;
}
// Titles in the README's Completed table that carry no MyAnimeList id (MAL does not list them).
function parseExtras(md) {
  const out = [];
  let cur = null;
  for (const line of md.split('\n')) {
    const h = /^## (.+?)(?: \(\d+\))?$/.exec(line);
    if (h) { cur = h[1].trim(); continue; }
    if (line.startsWith('## ')) { cur = null; continue; }
    if (cur !== 'Completed') continue;
    const r = /^\| \d+ \| (.+?) \| (.+?) \|$/.exec(line);
    if (!r) continue;
    if (/^\d+$/.test(r[2])) continue;
    if (r[1].startsWith('[')) continue;
    const title = r[1].replace(/\s*\(no MAL(?: page)?\)\s*$/i, '').trim();
    if (title) out.push(title);
  }
  return out;
}
function genReadme(entries, prevOrders, extras) {
  const extraTitles = (extras || []).map(t => String(t).trim()).filter(t => t && !entries.some(e => e.title.trim().toLowerCase() === t.toLowerCase()));
  const counts = {};
  for (const s of ORDER) counts[s] = entries.filter(e => e.status === s).length;
  counts.Completed += extraTitles.length;
  const total = ORDER.reduce((n, s) => n + counts[s], 0);
  const L = ['# Watched Anime List', '',
    'MyAnimeList export (watched_anime_list.xml) containing **' + total + '** entries.',
    '', '## Summary', '', '| Status | Count |', '| --- | ---: |'];
  for (const s of ORDER) if (counts[s]) L.push('| ' + s + ' | ' + counts[s] + ' |');
  if (extraTitles.length) L.push('', 'Note: ' + extraTitles.join(', ') + ' ' + (extraTitles.length === 1 ? 'is' : 'are') + ' not listed on MyAnimeList, so ' + (extraTitles.length === 1 ? 'it has' : 'they have') + ' no MAL ID and ' + (extraTitles.length === 1 ? 'is' : 'are') + ' absent from the MAL XML export.');
  for (const s of ORDER) {
    const rows = entries.filter(e => e.status === s);
    const tail = s === 'Completed' ? extraTitles : [];
    if (!rows.length && !tail.length) continue;
    L.push('', '## ' + s + ' (' + (rows.length + tail.length) + ')', '', '| # | Title | MAL ID |', '| ---: | --- | --- |');
    const seq = orderedRows(rows, (prevOrders || {})[s]).map(e => ({
      k: sortKey(e.title),
      line: '[' + e.title + '](https://myanimelist.net/anime/' + e.id + ') | ' + e.id
    }));
    // Rows with no MAL id sit in the same alphabetical order as the rest of the table.
    for (const t of tail) {
      const k = sortKey(t);
      let pos = seq.length;
      for (let j = 0; j < seq.length; j++) if (seq[j].k > k) { pos = j; break; }
      seq.splice(pos, 0, { k, line: t + ' (no MAL page) | Not on MAL' });
    }
    seq.forEach((e, i) => {
      L.push('| ' + (i + 1) + ' | ' + e.line + ' |');
    });
  }
  return L.join('\n') + '\n';
}


function setStatus(xml, mal, status) {
  const re = new RegExp('(<anime>\\s*<series_animedb_id>' + mal + '</series_animedb_id>\\s*<series_title>[\\s\\S]*?</series_title>\\s*<my_status>)([\\s\\S]*?)(</my_status>)');
  return xml.replace(re, (m, a, b, c) => a + status + c);
}

module.exports = { ORDER, parseXml, addEntry, removeEntry, setStatus, sortKey, parseOrders, parseExtras, orderedRows, genReadme };

