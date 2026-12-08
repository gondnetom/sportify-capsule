const KEY = 'sportify-gacha-v1';

const empty = () => ({
  pt: 0,
  owned: {},
  fav: {},
  packs: ['all'],
  pack: 'all',
  pulls: 0,
  best: null,
  hist: [],
  ten: false,
  fx: 'sr',
  snd: true,
  claimed: {},
  lists: [],
});

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...JSON.parse(raw) };
  } catch {
    return empty();
  }
}

export function writeSave(state) {
  const slim = {
    pt: state.pt,
    owned: state.owned,
    fav: state.fav,
    packs: state.packs,
    pack: state.pack,
    pulls: state.pulls,
    best: state.best,
    hist: state.hist.slice(0, 80),
    ten: state.ten,
    fx: state.fx,
    snd: state.snd,
    claimed: state.claimed || {},
    dup: state.dup ? 1 : 0,
    lists: Array.isArray(state.lists) ? state.lists : [],
  };
  localStorage.setItem(KEY, JSON.stringify(slim));
}

export function resetSave() {
  localStorage.removeItem(KEY);
  return empty();
}

export function exportSave(state) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(state))));
}

export function importSave(code) {
  const parsed = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
  return { ...empty(), ...parsed };
}
