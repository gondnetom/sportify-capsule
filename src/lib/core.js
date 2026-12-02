export const PACKS = [
  { key: 'all', name: '전체', cost: 0, color: '#e8002d' },
  { key: 'life', name: '먹방·라이프', cost: 100, color: '#e91e63' },
  { key: 'entertain', name: '예능·토크', cost: 100, color: '#f57c00' },
  { key: 'music', name: '음악·K-POP', cost: 100, color: '#00a3a3' },
  { key: 'knowledge', name: '지식·교양', cost: 100, color: '#5e35b1' },
  { key: 'game', name: '게임·실황', cost: 100, color: '#16a34a' },
  { key: 'lol', name: '롤', cost: 100, color: '#c89b3c' },
  { key: 'vtuber', name: '버튜버', cost: 100, color: '#1a73e8' },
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

export function formatSubs(n) {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(n % 100_000_000 === 0 ? 0 : 1)}억`;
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

export function avatarUrl(ch) {
  if (ch.icon) return /^https?:/.test(ch.icon) ? ch.icon : `https://yt3.ggpht.com/${ch.icon}=s400-c-k-c0x00ffffff-no-rj`;
  const bg = encodeURIComponent((PACKS.find((p) => p.key === ch.pack)?.color || '#ff0033').slice(1));
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials(ch.name))}&background=${bg}&color=fff&bold=true&size=256&font-size=0.4`;
}

export function channelUrl(ch) {
  if (ch.handle) return `https://www.youtube.com/@${ch.handle.replace(/^@/, '')}`;
  if (ch.channelId) return `https://www.youtube.com/channel/${ch.channelId}`;
  return null;
}

/** public/data/channels.json (scripts/crawl-kr.mjs 출력, 구독자 내림차순 배열 행) → 채널 객체 */
export function hydrateChannels(data) {
  return data.rows.map(([id, name, pack, subs, rank, handle, desc, icon], i) => ({
    id,
    channelId: id,
    no: i + 1,
    name,
    pack: data.packs[pack],
    subs,
    rank,
    handle: handle || null,
    desc,
    icon: icon || null,
  }));
}
