/**
 * 이미 있는 곡은 링크·청취 수를 유지하고, 장르를 맞춰 총 4만 곡이 될 때까지 더 넣는다.
 *   node scripts/fetch-more.mjs --total=40000
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../public/data/tracks.json');
const MB = 'https://musicbrainz.org/ws/2';
const contact = process.env.MB_CONTACT || 'https://github.com/gondnetom/sportify-capsule';
const ua = `SportifyCapsule/0.1 (${contact})`;
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const TOTAL = Number(args.total || 40000);
const PACKS = ['pop', 'rock', 'metal', 'punk', 'hiphop', 'rnb', 'electronic', 'jazz', 'blues', 'classical', 'folk', 'country', 'funk', 'reggae', 'latin', 'world', 'ambient', 'soundtrack', 'kpop', 'jpop', 'vocaloid'];
const QUERIES = Object.fromEntries([
  ['vocaloid', 'tag:vocaloid AND status:official'],
  ['kpop', 'tag:"k-pop" AND status:official'],
  ['jpop', 'tag:"j-pop" AND status:official'],
  ['soundtrack', 'tag:soundtrack AND status:official'],
  ['ambient', '(tag:ambient OR tag:experimental) AND status:official'],
  ['world', '(tag:"world music" OR tag:traditional) AND status:official'],
  ['latin', '(tag:latin OR tag:salsa OR tag:reggaeton OR tag:bachata) AND status:official'],
  ['reggae', '(tag:reggae OR tag:dancehall OR tag:ska) AND status:official'],
  ['funk', '(tag:funk OR tag:disco) AND status:official'],
  ['country', '(tag:country OR tag:bluegrass) AND status:official'],
  ['folk', 'tag:folk AND status:official'],
  ['classical', 'tag:classical AND status:official'],
  ['blues', 'tag:blues AND status:official'],
  ['jazz', 'tag:jazz AND status:official'],
  ['electronic', '(tag:electronic OR tag:edm OR tag:techno OR tag:house) AND status:official'],
  ['rnb', '(tag:"r&b" OR tag:soul) AND status:official'],
  ['hiphop', '(tag:"hip hop" OR tag:rap) AND status:official'],
  ['metal', 'tag:metal AND status:official'],
  ['punk', 'tag:punk AND status:official'],
  ['rock', 'tag:rock AND status:official'],
  ['pop', 'tag:pop AND status:official'],
]);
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
      console.warn(`연결 실패, 다시 시도 ${attempt + 1}`);
      await sleep(4000);
      return mb(pathname, attempt + 1);
    }
    throw err;
  }
  if ((res.status === 503 || res.status === 429) && attempt < 6) {
    console.warn(`MusicBrainz ${res.status}, 다시 시도 ${attempt + 1}`);
    await sleep(4000);
    return mb(pathname, attempt + 1);
  }
  if (!res.ok) throw new Error(`MusicBrainz ${res.status} ${pathname.slice(0, 160)}`);
  return res.json();
}

async function searchPage(query, offset) {
  try {
    return await mb(`/recording?query=${encodeURIComponent(query)}&limit=100&offset=${offset}`);
  } catch (err) {
    if (String(err.message).includes('400')) return { recordings: [], count: 0 };
    throw err;
  }
}

function artistOf(rec) {
  return (rec['artist-credit'] || []).map((a) => a.name || a.artist?.name).filter(Boolean).join(', ');
}

function coverOf(rec) {
  const rel = (rec.releases || []).find((r) => r.id);
  return rel ? `https://coverartarchive.org/release/${rel.id}/front-250` : '';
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
      console.warn(`ListenBrainz ${res.status}`);
      return [];
    }
    return res.json();
  } catch (err) {
    if (attempt < 4) {
      console.warn(`ListenBrainz 연결 실패, 다시 시도 ${attempt + 1}`);
      await sleep(2000);
      return postListens(chunk, attempt + 1);
    }
    console.warn(err.message);
    return [];
  }
}

async function fillListens(rows) {
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const body = await postListens(chunk);
    const byId = new Map(body.map((row) => [row.recording_mbid, Number(row.total_listen_count) || 0]));
    for (const row of chunk) row[4] = byId.get(row[0]) || 0;
    await sleep(200);
  }
}

function rankOf(index, total) {
  const share = total ? (index + 1) / total : 1;
  return (TIERS.find((t) => share <= t.share) || TIERS.at(-1)).key;
}

function save(data) {
  const tmp = `${OUT}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, OUT);
}

const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const seen = new Set(data.rows.map((r) => r[0]));
const base = Math.floor(TOTAL / PACKS.length);
const extra = TOTAL - base * PACKS.length;
const targetOf = (name) => base + (PACKS.indexOf(name) < extra ? 1 : 0);
const countOf = (packIndex) => data.rows.reduce((n, row) => n + (row[3] === packIndex ? 1 : 0), 0);

async function moreFor(name) {
  const packIndex = data.packs.indexOf(name);
  const target = targetOf(name);
  const need = target - countOf(packIndex);
  if (need <= 0) return [];
  const query = QUERIES[name];
  const got = [];
  const slices = spans().map((span) => ({
    query: `${query} AND firstreleasedate:${span}`,
    offset: 0,
    done: false,
  }));
  const pull = (recs) => {
    for (const rec of recs) {
      if (!rec.id || rec.video || seen.has(rec.id)) continue;
      seen.add(rec.id);
      got.push([rec.id, rec.title || '', artistOf(rec), packIndex, 0, 'N', coverOf(rec), '', '', '', '']);
      if (got.length >= need) break;
    }
  };
  while (got.length < need && slices.some((s) => !s.done)) {
    for (const slice of slices) {
      if (slice.done || got.length >= need) continue;
      const page = await searchPage(slice.query, slice.offset);
      const recs = page.recordings || [];
      pull(recs);
      console.log(`  ${name} +${got.length}/${need} · ${slice.offset}`);
      slice.offset += 100;
      if (!recs.length || recs.length < 100 || slice.offset > 400) slice.done = true;
    }
  }
  if (got.length < need) {
    for (let offset = 0; got.length < need && offset <= 400; offset += 100) {
      const page = await searchPage(query, offset);
      const recs = page.recordings || [];
      if (!recs.length) break;
      pull(recs);
      console.log(`  ${name} +${got.length}/${need} · 전체 ${offset}`);
      if (recs.length < 100) break;
    }
  }
  return got;
}

for (const name of PACKS) {
  const packIndex = data.packs.indexOf(name);
  const before = countOf(packIndex);
  console.log(`\n${name} ${before}/${targetOf(name)}`);
  const added = await moreFor(name);
  if (added.length) {
    console.log(`${name} 청취 수 ${added.length}`);
    await fillListens(added);
    data.rows.push(...added);
  }
  const mine = data.rows.filter((row) => row[3] === packIndex);
  mine.sort((a, b) => b[4] - a[4] || String(a[1]).localeCompare(String(b[1])));
  mine.forEach((row, i) => {
    row[5] = rankOf(i, mine.length);
  });
  save(data);
  console.log(`${name} ${mine.length}곡 · 전체 ${data.rows.length}`);
}

data.rows.sort((a, b) => b[4] - a[4] || String(a[1]).localeCompare(String(b[1])));
save(data);
const byPack = Object.fromEntries(PACKS.map((name) => [name, countOf(data.packs.indexOf(name))]));
console.log(JSON.stringify(byPack));
console.log(`tracks.json ${data.rows.length}곡`);
