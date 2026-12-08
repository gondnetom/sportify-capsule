/**
 * 장르마다 MusicBrainz 녹음 N곡(기본 1000)을 받아 public/data/tracks.json 에 쓴다.
 * 제목·아티스트는 MusicBrainz, 앨범 이미지는 Cover Art Archive 주소,
 * 청취 수는 ListenBrainz 묶음 조회다.
 *
 *   npm run data:fetch
 *   npm run data:fetch -- --per=1000
 *
 * 작곡·작사와 스트리밍 고유 주소는 녹음 단건 조회가 필요해서 이 일괄 수집에는 넣지 않는다.
 * 감상 버튼은 제목과 아티스트로 Spotify · Apple Music · YouTube 를 연다.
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
const PER = Number(args.per || 1000);

const PACKS = ['pop', 'rock', 'metal', 'punk', 'hiphop', 'rnb', 'electronic', 'jazz', 'blues', 'classical', 'folk', 'country', 'funk', 'reggae', 'latin', 'world', 'ambient', 'soundtrack', 'kpop', 'jpop', 'vocaloid'];
const QUERIES = [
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

async function mb(pathname, attempt = 0) {
  await sleep(1100);
  const res = await fetch(`${MB}${pathname}${pathname.includes('?') ? '&' : '?'}fmt=json`, {
    headers: { 'User-Agent': ua, Accept: 'application/json' },
  });
  if ((res.status === 503 || res.status === 429) && attempt < 6) {
    console.warn(`MusicBrainz ${res.status}, 다시 시도 ${attempt + 1}`);
    await sleep(5000);
    return mb(pathname, attempt + 1);
  }
  if (!res.ok) throw new Error(`MusicBrainz ${res.status} ${pathname.slice(0, 180)}`);
  return res.json();
}

function artistOf(rec) {
  return (rec['artist-credit'] || []).map((a) => a.name || a.artist?.name).filter(Boolean).join(', ');
}

function coverOf(rec) {
  const rel = (rec.releases || []).find((r) => r.id);
  return rel ? `https://coverartarchive.org/release/${rel.id}/front-250` : '';
}

const DATE_SLICES = ['[0000 TO 1979]', '[1980 TO 1989]', '[1990 TO 1999]', '[2000 TO 2009]', '[2010 TO 2014]', '[2015 TO 2019]', '[2020 TO 2026]', '[2027 TO 2099]'];

async function searchPage(query, offset) {
  try {
    return await mb(`/recording?query=${encodeURIComponent(query)}&limit=100&offset=${offset}`);
  } catch (err) {
    if (String(err.message).includes('400')) return { recordings: [], count: 0 };
    throw err;
  }
}

function take(recs, got, seen, pack) {
  for (const rec of recs) {
    if (!rec.id || rec.video || seen.has(rec.id)) continue;
    seen.add(rec.id);
    got.push({
      id: rec.id,
      title: rec.title || '',
      artist: artistOf(rec),
      pack,
      listens: 0,
      cover: coverOf(rec),
      credit: '',
      spotify: '',
      apple: '',
      youtube: '',
    });
    if (got.length >= PER) break;
  }
}

async function fillGenre(pack, query, seen) {
  const got = [];
  const slices = DATE_SLICES.map((span) => ({
    query: `${query} AND firstreleasedate:${span}`,
    offset: 0,
    done: false,
  }));
  while (got.length < PER && slices.some((s) => !s.done)) {
    for (const slice of slices) {
      if (slice.done || got.length >= PER) continue;
      const data = await searchPage(slice.query, slice.offset);
      const recs = data.recordings || [];
      take(recs, got, seen, pack);
      const total = Number(data.count || 0);
      console.log(`  ${pack} ${got.length}/${PER} · slice ${slice.offset}`);
      slice.offset += 100;
      if (!recs.length || recs.length < 100 || slice.offset > 400 || slice.offset >= total) slice.done = true;
    }
  }
  if (got.length < PER) {
    for (let offset = 0; got.length < PER && offset <= 400; offset += 100) {
      const data = await searchPage(query, offset);
      const recs = data.recordings || [];
      if (!recs.length) break;
      take(recs, got, seen, pack);
      console.log(`  ${pack} ${got.length}/${PER} · 전체 ${offset}`);
      if (recs.length < 100) break;
    }
  }
  return got;
}

async function fillListens(tracks) {
  for (let i = 0; i < tracks.length; i += 100) {
    const chunk = tracks.slice(i, i + 100);
    const res = await fetch('https://api.listenbrainz.org/1/popularity/recording', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ recording_mbids: chunk.map((t) => t.id) }),
    });
    if (!res.ok) {
      console.warn(`ListenBrainz ${res.status} @ ${i}`);
      await sleep(1500);
      continue;
    }
    const rows = await res.json();
    const byId = new Map(rows.map((row) => [row.recording_mbid, Number(row.total_listen_count) || 0]));
    for (const track of chunk) track.listens = byId.get(track.id) || 0;
    console.log(`청취 ${Math.min(i + chunk.length, tracks.length)}/${tracks.length}`);
    await sleep(200);
  }
}

function rankOf(index, total) {
  const share = total ? (index + 1) / total : 1;
  return (TIERS.find((t) => share <= t.share) || TIERS.at(-1)).key;
}

const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const seen = new Set();
const tracks = [];
for (const [pack, query] of QUERIES) {
  console.log(`\n${pack}`);
  const got = await fillGenre(pack, query, seen);
  tracks.push(...got);
  console.log(`${pack} ${got.length}곡`);
}

console.log(`\n곡 ${tracks.length} · 청취 수 조회`);
await fillListens(tracks);

for (const pack of PACKS) {
  const list = tracks.filter((t) => t.pack === pack).sort((a, b) => b.listens - a.listens || a.title.localeCompare(b.title));
  list.forEach((t, i) => {
    t.rank = rankOf(i, list.length);
  });
}
tracks.sort((a, b) => b.listens - a.listens || a.title.localeCompare(b.title));

const rows = tracks.map((t) => [
  t.id,
  t.title,
  t.artist,
  PACKS.indexOf(t.pack),
  t.listens,
  t.rank,
  t.cover,
  t.credit,
  t.spotify,
  t.apple,
  t.youtube,
]);
fs.writeFileSync(OUT, JSON.stringify({
  ver: 'sportify',
  date: new Date().toISOString().slice(0, 10),
  packs: PACKS,
  ranks: prev.ranks,
  cols: prev.cols,
  rows,
}));
const byPack = Object.fromEntries(PACKS.map((p) => [p, tracks.filter((t) => t.pack === p).length]));
console.log(JSON.stringify(byPack));
console.log(`tracks.json ${rows.length}곡`);
