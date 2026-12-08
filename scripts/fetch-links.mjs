/**
 * 각 녹음의 MusicBrainz URL 관계를 받아 tracks.json 의 Spotify · Apple Music · YouTube 칸을 채운다.
 * 이미 조회한 곡은 scripts/.links-done.json 에 남아 이어서 돌릴 수 있다.
 *
 *   node scripts/fetch-links.mjs --per=80
 * 장르마다 조회 수가 per 에 닿을 때까지, 덜 본 장르부터 번갈아 채운다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../public/data/tracks.json');
const DONE_FILE = path.join(__dirname, '.links-done.json');
const contact = process.env.MB_CONTACT || 'https://github.com/gondnetom/sportify-capsule';
const ua = `SportifyCapsule/0.1 (${contact})`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadDone() {
  try {
    return new Set(JSON.parse(fs.readFileSync(DONE_FILE, 'utf8')));
  } catch {
    return new Set();
  }
}

function saveDone(done) {
  fs.writeFileSync(DONE_FILE, JSON.stringify([...done]));
}

function saveTracks(data) {
  const tmp = `${OUT}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, OUT);
}

function pick(urls) {
  let spotify = '';
  let apple = '';
  let youtube = '';
  for (const u of urls) {
    if (!spotify && /open\.spotify\.com\/track\//.test(u)) spotify = u.split('?')[0];
    if (!apple && /music\.apple\.com\/.+\/(song|album)\//.test(u)) apple = u;
    if (/youtu\.be\/|youtube\.com\/watch|music\.youtube\.com\/watch/.test(u)) {
      if (!youtube || /music\.youtube\.com\/watch/.test(u)) youtube = u;
    }
  }
  return [spotify, apple, youtube];
}

async function urlsOf(mbid, attempt = 0) {
  await sleep(1100);
  let res;
  try {
    res = await fetch(`https://musicbrainz.org/ws/2/recording/${mbid}?inc=url-rels&fmt=json`, {
      headers: { 'User-Agent': ua, Accept: 'application/json' },
    });
  } catch (err) {
    if (attempt < 5) {
      console.warn(`연결 실패 ${mbid}, 다시 시도 ${attempt + 1}`);
      await sleep(4000);
      return urlsOf(mbid, attempt + 1);
    }
    throw err;
  }
  if ((res.status === 503 || res.status === 429) && attempt < 6) {
    console.warn(`MusicBrainz ${res.status}, 다시 시도 ${attempt + 1}`);
    await sleep(4000);
    return urlsOf(mbid, attempt + 1);
  }
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`MusicBrainz ${res.status} ${mbid}`);
  const body = await res.json();
  return (body.relations || []).map((rel) => rel.url?.resource).filter(Boolean);
}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const PER = Number(args.per || 80);

const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const done = loadDone();
const queues = data.packs.map(() => []);
const lookedCount = data.packs.map(() => 0);
for (const row of data.rows) {
  const pack = row[3];
  if (pack == null || pack < 0) continue;
  if (done.has(row[0])) lookedCount[pack] += 1;
  else queues[pack].push(row);
}

function nextPack() {
  let pick = -1;
  let least = Infinity;
  for (let i = 0; i < queues.length; i++) {
    if (lookedCount[i] >= PER || !queues[i].length) continue;
    if (lookedCount[i] < least) {
      least = lookedCount[i];
      pick = i;
    }
  }
  return pick;
}

let looked = 0;
let linked = 0;
console.log(data.packs.map((name, i) => `${name} ${lookedCount[i]}/${PER}`).join(' · '));
while (true) {
  const pack = nextPack();
  if (pack < 0) break;
  const row = queues[pack].shift();
  const urls = await urlsOf(row[0]);
  const [spotify, apple, youtube] = pick(urls);
  row[8] = spotify;
  row[9] = apple;
  row[10] = youtube;
  done.add(row[0]);
  lookedCount[pack] += 1;
  looked += 1;
  if (spotify || apple || youtube) linked += 1;
  if (looked % data.packs.length === 0) {
    saveTracks(data);
    saveDone(done);
    const low = data.packs.map((name, i) => `${name} ${lookedCount[i]}`).join(' ');
    console.log(`조회 +${looked} · 링크 +${linked} · ${low}`);
  }
}
saveTracks(data);
saveDone(done);
console.log(`장르별 ${PER}곡 조회 끝 · 이번 실행 링크 ${linked}`);
console.log(data.packs.map((name, i) => `${name} ${lookedCount[i]}`).join(' · '));
