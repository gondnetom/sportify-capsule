/**
 * K-POP이 목표에 못 미치면 다른 표기로 나머지를 채운다.
 *   node scripts/fetch-kpop-extra.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../public/data/tracks.json');
const MB = 'https://musicbrainz.org/ws/2';
const ua = 'SportifyCapsule/0.1 (https://github.com/gondnetom/sportify-capsule)';
const QUERIES = [
  'tag:kpop AND status:official',
  'tag:"korean pop" AND status:official',
  'tag:"k pop" AND status:official',
  'tag:k-pop',
  'tag:"korean ballad" AND status:official',
  'tag:"korean r&b" AND status:official',
];
const TIERS = [
  { key: 'LR', share: 0.005 },
  { key: 'UR', share: 0.03 },
  { key: 'SSR', share: 0.1 },
  { key: 'SR', share: 0.3 },
  { key: 'R', share: 0.7 },
  { key: 'N', share: 1 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function spans() {
  const list = ['[0000 TO 1949]'];
  for (let y = 1950; y <= 2024; y += 5) list.push(`[${y} TO ${Math.min(y + 4, 2024)}]`);
  list.push('[2025 TO 2026]');
  return list;
}

async function mb(pathname, attempt = 0) {
  await sleep(1100);
  let res;
  try {
    res = await fetch(`${MB}${pathname}${pathname.includes('?') ? '&' : '?'}fmt=json`, {
      headers: { 'User-Agent': ua, Accept: 'application/json' },
    });
  } catch (err) {
    if (attempt < 5) {
      await sleep(3000);
      return mb(pathname, attempt + 1);
    }
    throw err;
  }
  if ((res.status === 503 || res.status === 429) && attempt < 6) {
    console.warn(`MusicBrainz ${res.status}`);
    await sleep(4000);
    return mb(pathname, attempt + 1);
  }
  if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
  return res.json();
}

async function searchPage(query, offset) {
  try {
    return await mb(`/recording?query=${encodeURIComponent(query)}&limit=100&offset=${offset}`);
  } catch (err) {
    if (String(err.message).includes('400')) return { recordings: [] };
    throw err;
  }
}

const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const packIndex = data.packs.indexOf('kpop');
const seen = new Set(data.rows.map((r) => r[0]));
const target = 1905;
let have = data.rows.filter((r) => r[3] === packIndex).length;
console.log(`kpop ${have}/${target}`);

function artistOf(rec) {
  return (rec['artist-credit'] || []).map((a) => a.name || a.artist?.name).filter(Boolean).join(', ');
}
function coverOf(rec) {
  const rel = (rec.releases || []).find((r) => r.id);
  return rel ? `https://coverartarchive.org/release/${rel.id}/front-250` : '';
}

const added = [];
for (const query of QUERIES) {
  if (have >= target) break;
  console.log(`\n${query}`);
  for (const span of spans()) {
    if (have >= target) break;
    for (let offset = 0; offset <= 400 && have < target; offset += 100) {
      const page = await searchPage(`${query} AND firstreleasedate:${span}`, offset);
      const recs = page.recordings || [];
      let n = 0;
      for (const rec of recs) {
        if (!rec.id || rec.video || seen.has(rec.id)) continue;
        seen.add(rec.id);
        added.push([rec.id, rec.title || '', artistOf(rec), packIndex, 0, 'N', coverOf(rec), '', '', '', '']);
        have += 1;
        n += 1;
        if (have >= target) break;
      }
      if (n) console.log(`  ${have}/${target}`);
      if (recs.length < 100) break;
    }
  }
}

async function postListens(chunk, attempt = 0) {
  try {
    const res = await fetch('https://api.listenbrainz.org/1/popularity/recording', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ recording_mbids: chunk.map((r) => r[0]) }),
    });
    if (!res.ok) {
      if (attempt < 4) {
        await sleep(1500);
        return postListens(chunk, attempt + 1);
      }
      return [];
    }
    return res.json();
  } catch {
    if (attempt < 4) {
      await sleep(2000);
      return postListens(chunk, attempt + 1);
    }
    return [];
  }
}

for (let i = 0; i < added.length; i += 100) {
  const chunk = added.slice(i, i + 100);
  const body = await postListens(chunk);
  const byId = new Map(body.map((row) => [row.recording_mbid, Number(row.total_listen_count) || 0]));
  for (const row of chunk) row[4] = byId.get(row[0]) || 0;
  await sleep(200);
}

data.rows.push(...added);
const mine = data.rows.filter((row) => row[3] === packIndex);
mine.sort((a, b) => b[4] - a[4] || String(a[1]).localeCompare(String(b[1])));
mine.forEach((row, i) => {
  const share = (i + 1) / mine.length;
  row[5] = (TIERS.find((t) => share <= t.share) || TIERS.at(-1)).key;
});
data.rows.sort((a, b) => b[4] - a[4] || String(a[1]).localeCompare(String(b[1])));
const tmp = `${OUT}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(data));
fs.renameSync(tmp, OUT);
console.log(`kpop ${mine.length} · 전체 ${data.rows.length} · 추가 ${added.length}`);
