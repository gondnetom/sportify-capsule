/** 뽑은 카드 표지는 Apple 이미지 CDN을 먼저 쓴다. Cover Art Archive는 주소가 한 번 더 넘어가서 느리다. */

const KEY = 'sportify-covers-v1';
let mem = null;
const pending = new Map();
let active = 0;
const queue = [];

function box() {
  if (mem) return mem;
  try {
    mem = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    mem = {};
  }
  return mem;
}

function remember(id, url) {
  if (!id || !url) return;
  const data = box();
  data[id] = url;
  const keys = Object.keys(data);
  while (keys.length > 240) delete data[keys.shift()];
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* 저장 한도면 메모리 캐시만 쓴다 */
  }
}

export function cachedArt(id) {
  return (id && box()[id]) || '';
}

export function coverSrc(track) {
  return cachedArt(track?.id) || track?._icon || track?._fb || '';
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function sameSong(result, track) {
  const got = norm(result?.trackName);
  const want = norm(track?.name);
  if (!got || !want) return false;
  if (got.includes(want) || want.includes(got)) return true;
  const words = want.split(' ').filter((w) => w.length > 1);
  if (!words.length) return false;
  const have = new Set(got.split(' '));
  const hit = words.filter((w) => have.has(w)).length;
  return hit / words.length >= 0.6;
}

function artwork(url) {
  return String(url || '').replace('100x100bb', '300x300bb');
}

function pump() {
  while (active < 2 && queue.length) {
    const job = queue.shift();
    active += 1;
    job().finally(() => {
      active -= 1;
      pump();
    });
  }
}

function lookup(track) {
  const id = track?.id;
  if (!id) return Promise.resolve('');
  const hit = cachedArt(id);
  if (hit) return Promise.resolve(hit);
  if (pending.has(id)) return pending.get(id);
  const task = new Promise((resolve) => {
    queue.push(async () => {
      let url = '';
      try {
        const q = [track.artist, track.name].filter(Boolean).join(' ');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3500);
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=1`,
          { signal: ctrl.signal },
        );
        clearTimeout(timer);
        if (res.ok) {
          const json = await res.json();
          const found = json.results?.[0];
          if (found && sameSong(found, track)) url = artwork(found.artworkUrl100);
        }
      } catch {
        url = '';
      }
      if (url) remember(id, url);
      pending.delete(id);
      resolve(url);
    });
    pump();
  });
  pending.set(id, task);
  return task;
}

/** 연출이 돌아가는 동안 표지 주소를 미리 받아 둔다 */
export function warmCover(track) {
  if (!track?.id || cachedArt(track.id)) return;
  if (queue.length > 4) return;
  lookup(track);
}

/** 카드가 화면에 붙으면 캐시나 Apple CDN 표지로 바꾼다. 없으면 기존 표지를 쓴다 */
export function primeCover(card) {
  const img = card?.querySelector?.('.art img');
  if (!img || img.dataset.primed) return;
  img.dataset.primed = '1';
  const id = img.dataset.id;
  const hit = cachedArt(id);
  if (hit) {
    img.src = hit;
    return;
  }
  const track = { id, name: img.dataset.title || '', artist: img.dataset.artist || '' };
  lookup(track).then((url) => {
    if (!img.isConnected) return;
    if (url) img.src = url;
    else if (img.dataset.caa) img.src = img.dataset.caa;
  });
}
