export const PACKS = [
  { key: 'all', name: '전체', cost: 0, color: '#1DB954' },
  { key: 'pop', name: '팝', cost: 100, color: '#1DB954' },
  { key: 'rock', name: '록', cost: 100, color: '#e91429' },
  { key: 'metal', name: '메탈', cost: 100, color: '#8d1d1d' },
  { key: 'punk', name: '펑크', cost: 100, color: '#ff6d00' },
  { key: 'hiphop', name: '힙합', cost: 100, color: '#f5b400' },
  { key: 'rnb', name: 'R&B/소울', cost: 100, color: '#ba68c8' },
  { key: 'electronic', name: '일렉트로닉', cost: 100, color: '#00b4d8' },
  { key: 'jazz', name: '재즈', cost: 100, color: '#c9a227' },
  { key: 'blues', name: '블루스', cost: 100, color: '#1565c0' },
  { key: 'classical', name: '클래식', cost: 100, color: '#8d6e63' },
  { key: 'folk', name: '포크', cost: 100, color: '#6d8b4e' },
  { key: 'country', name: '컨트리', cost: 100, color: '#d4a017' },
  { key: 'funk', name: '펑크/디스코', cost: 100, color: '#ff4081' },
  { key: 'reggae', name: '레게', cost: 100, color: '#2e7d32' },
  { key: 'latin', name: '라틴', cost: 100, color: '#ff7043' },
  { key: 'world', name: '월드/전통', cost: 100, color: '#00897b' },
  { key: 'ambient', name: '앰비언트', cost: 100, color: '#7e57c2' },
  { key: 'soundtrack', name: '사운드트랙', cost: 100, color: '#5c6bc0' },
  { key: 'kpop', name: 'K-POP', cost: 100, color: '#ff4d8d' },
  { key: 'jpop', name: 'J-POP', cost: 100, color: '#ec407a' },
  { key: 'vocaloid', name: '보컬로이드', cost: 100, color: '#39c5bb' },
];

export const DEFAULT_RANKS = [
  { key: 'LR', rate: 0.5, pt: 150 },
  { key: 'UR', rate: 1.5, pt: 50 },
  { key: 'SSR', rate: 6, pt: 20 },
  { key: 'SR', rate: 12, pt: 10 },
  { key: 'R', rate: 30, pt: 4 },
  { key: 'N', rate: 50, pt: 2 },
];

export const SHIMEI_COST = { N: 300, R: 900, SR: 3000, SSR: 9000, UR: 30000, LR: 90000 };

export const FOIL = {
  N: { foil: 'linear-gradient(115deg,#cfcfcf,#f7f7f7 40%,#b8b8b8 70%,#eee)', glow: '#ffffff55' },
  R: { foil: 'linear-gradient(115deg,#8fd3ff,#e8f7ff 35%,#4da3ff 70%,#cfefff)', glow: '#4da3ff66' },
  SR: { foil: 'linear-gradient(115deg,#c79bff,#f3e8ff 35%,#9b5cff 70%,#dcc4ff)', glow: '#b56bff66' },
  SSR: { foil: 'linear-gradient(115deg,#ffd54f,#fff8e1 35%,#ffb300 70%,#ffe082)', glow: '#ffc53166' },
  UR: { foil: 'linear-gradient(115deg,#ff6b81,#ffe3e8 30%,#ff2d4a 65%,#ffb3c0)', glow: '#ff2d4a66' },
  LR: { foil: 'linear-gradient(115deg,#ff6b6b,#ffe66d 25%,#4ecdc4 50%,#a78bfa 75%,#ff6b6b)', glow: '#ffffff66' },
};

export function groupByRank(list) {
  const g = {};
  for (const c of list) (g[c.rank] || (g[c.rank] = [])).push(c);
  return g;
}

export function rankOdds(rates, groups, order) {
  const has = order.filter((k) => (groups[k] || []).length);
  const total = has.reduce((s, k) => s + rates[k], 0) || 1;
  return Object.fromEntries(has.map((k) => [k, rates[k] / total]));
}

export function drawFrom(groups, rates, order, rnd = Math.random, filterFn = null) {
  const filtered = {};
  for (const k of order) {
    const arr = (groups[k] || []).filter((c) => !filterFn || filterFn(c));
    if (arr.length) filtered[k] = arr;
  }
  const odds = rankOdds(rates, filtered, order);
  const keys = Object.keys(odds);
  if (!keys.length) return null;
  let x = rnd();
  let key = keys[keys.length - 1];
  for (const k of keys) {
    if ((x -= odds[k]) < 0) {
      key = k;
      break;
    }
  }
  const l = filtered[key];
  return l[Math.min(l.length - 1, Math.floor(rnd() * l.length))];
}

export function formatCount(n) {
  n = Number(n) || 0;
  if (n >= 100_000_000) {
    const v = (n / 100_000_000).toFixed(n % 100_000_000 === 0 ? 0 : 1);
    return `${v}억`;
  }
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString('ko-KR')}만`;
  return n.toLocaleString('ko-KR');
}

export function initials(name) {
  const clean = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (/[\uac00-\ud7a3]/.test(parts[0])) return parts[0].slice(0, 2);
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

export function placeholderUrl(track) {
  const bg = encodeURIComponent((PACKS.find((p) => p.key === track.pack)?.color || '#1DB954').slice(1));
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials(track.name || '?'))}&background=${bg}&color=fff&bold=true&size=256&font-size=0.4`;
}

export function coverUrl(track) {
  return track.cover || placeholderUrl(track);
}

/** public/data/tracks.json (scripts/fetch-music.mjs 출력, 청취 수 내림차순 배열 행) → 곡 객체 */
export function hydrateTracks(data) {
  const packs = data.packs || [];
  return (data.rows || []).map(([id, title, artist, pack, listens, rank, cover, credit, spotify, apple, youtube], i) => ({
    id,
    no: i + 1,
    name: title,
    artist: artist || '',
    pack: typeof pack === 'number' ? packs[pack] : pack,
    listens: listens || 0,
    rank,
    cover: cover || null,
    credit: credit || '',
    spotify: spotify || null,
    apple: apple || null,
    youtube: youtube || null,
  }));
}
