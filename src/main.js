import './styles/app.css';
import { version } from '../package.json';
import {
  PACKS,
  DEFAULT_RANKS,
  FOIL,
  hydrateTracks,
  groupByRank,
  drawFrom,
  formatCount,
  coverUrl,
  placeholderUrl,
} from './lib/core.js';
import { warmCover, coverSrc, readyCover } from './lib/cover.js';
import { listenPageUrl, isPhone } from './lib/listen.js';
import { loadSave, writeSave, resetSave } from './lib/storage.js';
import { bindHolo, cardMarkup } from './lib/holo.js';
import { packMarkup } from './lib/pack.js';
import { FxCanvas, RANK_COLOR, rankIdx } from './lib/fx.js';
import { runOpening } from './lib/opening.js';
import { runCapsule } from './lib/capsule-opening.js';
import { runBulk } from './lib/bulk-opening.js';
import { Machine3D, webglOK } from './lib/machine3d.js';
import * as sfx from './lib/sfx.js';
import { prepareShare, shareKeyring } from './lib/share.js';
import { SETS } from './lib/sets.js';
if (import.meta.env.DEV) window.__share = { prepareShare, pick: (rank) => CH.find((c) => c.rank === rank) };

const $ = (id) => document.getElementById(id);
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const fb = img.dataset.fb;
  if (!fb || img.getAttribute('src') === fb) return;
  img.src = fb;
}, true);
const m3d = webglOK() ? new Machine3D() : null;
if (import.meta.env.DEV) window.__m3d = m3d;
const FX_MODES = [
  { key: 'all', label: '전부 보기' },
  { key: 'sr', label: '기본' },
  { key: 'skip', label: '건너뛰기' },
];
const Z_PAGE = 120;

let RANKS = DEFAULT_RANKS;
let RANK_KEYS = RANKS.map((r) => r.key);
let RATES = {};
let PT_MAP = {};
let CH = [];
let byId = {};
let POOLS = Object.fromEntries(PACKS.map((p) => [p.key, []]));
let GROUPS = {};

function useData(data) {
  RANKS = data.ranks || DEFAULT_RANKS;
  RANK_KEYS = RANKS.map((r) => r.key);
  RATES = Object.fromEntries(RANKS.map((r) => [r.key, r.rate]));
  PT_MAP = Object.fromEntries(RANKS.map((r) => [r.key, r.pt]));
  CH = hydrateTracks(data).map((c) => ({
    ...c,
    _icon: coverUrl(c),
    _fb: placeholderUrl(c),
    _listenText: formatCount(c.listens),
    _packName: (PACKS.find((p) => p.key === c.pack) || PACKS[0]).name,
  }));
  byId = Object.fromEntries(CH.map((c) => [c.id, c]));
  POOLS = Object.fromEntries(PACKS.map((p) => [p.key, p.key === 'all' ? CH : CH.filter((c) => c.pack === p.key)]));
  GROUPS = Object.fromEntries(PACKS.map((p) => [p.key, groupByRank(POOLS[p.key])]));
  const updated = data.date ? String(data.date).replaceAll('-', '.') : '';
  $('foot-ver').textContent = updated ? `v${version} · 마지막 업데이트 ${updated}` : `v${version}`;
}

const fx = new FxCanvas($('op-canvas'));

let S = loadSave();
if (!PACKS.some((p) => p.key === S.pack)) S.pack = 'all';
if (!FX_MODES.some((m) => m.key === S.fx)) S.fx = 'sr';
sfx.setMuted(!S.snd);
let zMode = 'own';
let zList = null;
let zCreating = false;
let zAdding = false;
let view = 'gacha';
let opening = null;
let homePackKey = null;

const currentPack = () => PACKS.find((p) => p.key === S.pack) || PACKS[0];
const ownedCount = (list) => list.filter((c) => S.owned[c.id]).length;
const uniqueOwned = () => ownedCount(CH);
const overlayOpen = () => !$('overlay').hidden;
/** 전부 모으면 S.dup: 이후로는 가진 카드도 다시 나온다(복원추출) */
const packDone = () => {
  const pool = POOLS[S.pack] || [];
  return pool.length > 0 && !S.dup && ownedCount(pool) >= pool.length;
};
const collectedMsg = () => `「${currentPack().name}」머신의 곡을 모두 모았어요! 다른 머신을 골라 보세요.`;

function save() {
  grantNewAch();
  writeSave(S);
  paintChrome();
  if (view === 'gacha') {
    paintPacks();
    paintOdds();
  }
  if (view === 'ach') paintAch();
}

function paintChrome() {
  $('pt').textContent = S.pt.toLocaleString('ko-KR');
  $('hud-pt').textContent = S.pt.toLocaleString('ko-KR');
  $('hud-z').textContent = uniqueOwned().toLocaleString('ko-KR');
  $('pull-ren').disabled = !S.ten && S.pt < 150;
  $('pull-ren').innerHTML = S.ten ? '10연속 뽑기' : '10연속<small>150p 해금</small>';
  $('pull-50').disabled = S.pt < 1000;
  $('pull-500').disabled = S.pt < 10000;
  const mode = FX_MODES.find((m) => m.key === S.fx);
  $('fx-tog').innerHTML = `연출: <b>${mode.label}</b> ▸`;
  $('snd-tog').innerHTML = `소리: <b>${S.snd ? '켜짐' : '꺼짐'}</b>`;
  $('snd-tog').setAttribute('aria-pressed', String(!!S.snd));
}

function paintPacks() {
  $('packs').innerHTML = PACKS.map((p) => {
    const has = S.packs.includes(p.key);
    const pool = POOLS[p.key];
    const left = pool.length - ownedCount(pool);
    const sub = !has ? `🔒${p.cost}p` : !pool.length ? '준비 중' : left ? `남은 ${left.toLocaleString('ko-KR')}곡` : '✓ 완료';
    return `<button type="button" class="pack ${S.pack === p.key ? 'on' : ''} ${has ? '' : 'locked'}" data-pack="${p.key}"><span>${p.name}</span><small>${sub}</small></button>`;
  }).join('');
  const box = $('packs');
  const on = box.querySelector('.pack.on');
  if (on && (on.offsetLeft < box.scrollLeft || on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth)) {
    box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }
}

function paintOdds() {
  const pack = currentPack();
  if (homePackKey !== pack.key) {
    homePackKey = pack.key;
    $('pack').style.setProperty('--amb', pack.color);
    if (m3d) {
      m3d.ready.then(() => m3d.setPack(currentPack()));
    } else {
      $('pack').innerHTML = packMarkup(pack, { hint: '탭해서 열기' });
      const pk = $('pack').querySelector('.pk');
      pk.classList.add('idle');
      bindHolo(pk);
    }
  }
}

/** 홈 화면 머신: 캔버스를 홈으로 되돌리고 비스듬히 둥실둥실 */
function homeMachine() {
  if (!m3d) return;
  $('pack').classList.add('m3d-home');
  m3d.mount($('pack'));
  const r = $('pack').getBoundingClientRect();
  m3d.setVisible(r.bottom > 0 && r.top < innerHeight && view === 'gacha');
  m3d.ready.then(() => {
    if (opening) return;
    m3d.removeLive();
    m3d.gatePivot.rotation.x = 0;
    m3d.dim(0);
    m3d.setIdle(true);
    $('pack').classList.add('ready');
  }).catch((err) => {
    console.error('[3d]', err);
    $('pack').textContent = '머신을 불러오지 못했어요. 새로고침해 주세요.';
  });
}

function setView(name) {
  view = name;
  $('view-gacha').hidden = name !== 'gacha';
  $('view-zukan').hidden = name !== 'zukan';
  $('view-ach').hidden = name !== 'ach';
  $('view-search').hidden = name !== 'search';
  $('nav-gacha').classList.toggle('on', name === 'gacha');
  $('nav-zukan').classList.toggle('on', name === 'zukan');
  $('nav-ach').classList.toggle('on', name === 'ach');
  $('nav-search').classList.toggle('on', name === 'search');
  document.body.classList.toggle('on-gacha', name === 'gacha');
  if (name === 'gacha') {
    paintPacks();
    paintOdds();
  }
  if (name === 'zukan') paintZukan();
  if (name === 'ach') paintAch();
  if (name === 'search') paintFinder();
}

function unlockPack(key) {
  const pack = PACKS.find((p) => p.key === key);
  if (!pack || S.packs.includes(key)) return;
  if (S.pt < pack.cost) {
    alert(`포인트가 ${pack.cost - S.pt}p 부족합니다.`);
    return;
  }
  S.pt -= pack.cost;
  S.packs.push(key);
  S.pack = key;
  save();
  sfx.playUnlock();
}

function drawCard(rates = RATES, allowed = null) {
  const card = drawFrom(GROUPS[S.pack], rates, RANK_KEYS, Math.random, (c) => (S.dup || !S.owned[c.id]) && (!allowed || allowed.has(c.rank)));
  if (!card) return null;
  const isNew = !S.owned[card.id];
  S.owned[card.id] = (S.owned[card.id] || 0) + 1;
  S.pulls += 1;
  const gain = PT_MAP[card.rank] || 2;
  S.pt += gain;
  if (!S.best || rankIdx(card.rank) > rankIdx(S.best)) S.best = card.rank;
  S.hist.unshift({ id: card.id, t: Date.now(), rank: card.rank, neu: isNew });
  warmCover(card);
  return { card, isNew, gain };
}

function canPull() {
  if (opening || overlayOpen()) return false;
  if (!S.packs.includes(S.pack)) {
    alert('아직 해금되지 않은 머신입니다.');
    return false;
  }
  if (!POOLS[S.pack]?.length) {
    alert('아직 이 장르의 곡 목록이 없어요. 목록을 넣은 뒤에 뽑을 수 있어요.');
    return false;
  }
  return true;
}

function pullOne(again = false) {
  if (!canPull()) return;
  const r = drawCard();
  if (!r) {
    alert(collectedMsg());
    return;
  }
  save();
  startOpening([r], 'one', again);
}

function pullTen(again = false) {
  if (!canPull()) return;
  if (packDone()) {
    alert(collectedMsg());
    return;
  }
  if (!S.ten) {
    if (S.pt < 150) {
      alert('10연속 해금에 150p가 필요합니다.');
      return;
    }
    if (!confirm('150p로 10연속을 해금할까요?')) return;
    S.pt -= 150;
    S.ten = true;
    sfx.playUnlock();
  }
  const results = [];
  for (let i = 0; i < 10; i++) {
    const r = drawCard();
    if (r) results.push(r);
  }
  save();
  if (results.length) startOpening(results, 'ten', again);
}

function pullBulk(count, cost, again = false) {
  if (!canPull()) return;
  if (S.pt < cost) {
    alert(`${count}연속에 ${cost.toLocaleString('ko-KR')}p가 필요해요. (${(cost - S.pt).toLocaleString('ko-KR')}p 부족)`);
    return;
  }
  const pool = POOLS[S.pack];
  const left = S.dup ? count : pool.length - ownedCount(pool);
  if (!left) {
    alert(collectedMsg());
    return;
  }
  const n = Math.min(count, left);
  if (n < count && !confirm(`이 머신에 남은 곡이 ${n.toLocaleString('ko-KR')}곡이에요. ${cost.toLocaleString('ko-KR')}p로 남은 곡을 모두 뽑을까요?`)) return;
  S.pt -= cost;
  const results = [];
  for (let i = 0; i < n; i++) {
    const r = drawCard();
    if (!r) break;
    results.push(r);
  }
  if (!results.length) {
    S.pt += cost;
    save();
    return;
  }
  save();
  startOpening(results, 'bulk', again, { count, cost });
}

function openOverlay() {
  $('overlay').hidden = false;
  document.body.classList.add('lock');
}

function startOpening(results, kind, again = false, meta = null) {
  openOverlay();
  const ov = $('overlay');
  ov.classList.add('opening');
  const common = {
    overlay: ov,
    body: $('ov-body'),
    fxLayer: $('op-fx'),
    fx,
    results,
    cardHtml: (r) => cardMarkup(r.card, { isNew: r.isNew, foil: FOIL[r.card.rank] }),
    onFinish: () => {
      ov.classList.remove('opening');
      opening = null;
      renderActions(results, kind, meta);
      flushAchToast();
    },
  };
  if (kind === 'bulk') {
    if (m3d) {
      $('op-stage').hidden = false;
      m3d.setVisible(true);
    } else $('op-stage').hidden = true;
    opening = runBulk({ ...common, m3d, stage: $('op-stage'), count: meta.count, again });
    if (S.fx === 'skip') opening.skip();
    return;
  }
  if (m3d) {
    $('op-stage').hidden = false;
    m3d.setVisible(true);
    opening = runCapsule({
      ...common,
      m3d,
      stage: $('op-stage'),
      cinematic: kind === 'one' && !again,
      again,
      holdAt: (k) => S.fx === 'all' || (S.fx === 'sr' && rankIdx(k) >= rankIdx('SR')),
    });
    if (S.fx === 'skip') opening.skip();
    return;
  }
  opening = runOpening({ ...common, pack: currentPack() });
  const best = results.reduce((b, r) => Math.max(b, rankIdx(r.card.rank)), 0);
  if (S.fx === 'skip' || (S.fx === 'sr' && best < rankIdx('SR'))) opening.skip();
}

async function showDetail(card) {
  openOverlay();
  $('op-stage').hidden = true;
  await readyCover(card);
  const lv = rankIdx(card.rank);
  const fxl = $('op-fx');
  fxl.className = `op-fx c-${card.rank}`;
  fxl.style.setProperty('--lc', RANK_COLOR[card.rank]);
  fxl.style.setProperty('--lv', String(lv));
  $('ov-body').innerHTML = `
    <div class="op-scene"><div class="holo-stage">${cardMarkup(card, { foil: FOIL[card.rank] })}</div></div>
    <div class="op-actions"></div>`;
  bindHolo($('ov-body').querySelector('.holo-card'), { follow: true });
  renderActions([{ card, isNew: false, gain: 0 }], 'detail');
}

let placeCardLinks = () => {};
addEventListener('resize', () => placeCardLinks());

const svg = (d, fill = 'none') =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="${fill}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  link: svg('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  heart: (on) => svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', on ? 'currentColor' : 'none'),
  share: svg('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>'),
  again: svg('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
};
const btnHtml = (icon, text) => `${icon}<span>${text}</span>`;
const favLabel = (id) => btnHtml(ICON.heart(!!S.fav[id]), S.fav[id] ? '즐겨찾기됨' : '즐겨찾기');

let sharing = false;

/** 카드 아래 감상하기 / 즐겨찾기 / 공유하기. host 는 position 이 있는 컨테이너 */
function mountCardLinks(host, card) {
  const links = document.createElement('div');
  links.className = 'card-links actions';
  const href = listenPageUrl(card);
  links.innerHTML = `
    <a href="${escapeText(href)}" target="_blank" rel="noopener noreferrer" data-act="listen">${btnHtml(ICON.link, '감상하기')}</a>
    <button type="button" data-act="fav">${favLabel(card.id)}</button>
    <button type="button" data-act="share">${btnHtml(ICON.share, '공유하기')}</button>`;
  host.appendChild(links);
  links.onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    e.stopPropagation();
    if (btn.dataset.act === 'listen') {
      if (isPhone()) {
        e.preventDefault();
        location.assign(listenPageUrl(card));
      }
      return;
    }
    if (btn.dataset.act === 'fav') {
      if (S.fav[card.id]) delete S.fav[card.id];
      else S.fav[card.id] = 1;
      save();
      if (S.fav[card.id]) sfx.play('fav');
      btn.innerHTML = favLabel(card.id);
      return;
    }
    if (sharing) return;
    sharing = true;
    await shareKeyring(card);
    sharing = false;
  };
  // 연출이 끝난 뒤 한가할 때 공유 이미지를 만들어 둔다
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
  setTimeout(() => links.isConnected && idle(() => links.isConnected && prepareShare(card)), 900);
  placeCardLinks = () => {
    const target = host.querySelector('.op-cards, .holo-stage');
    if (!target || !links.isConnected) return;
    const edge = target.querySelector('.acr') || target;
    const hr = host.getBoundingClientRect();
    const top = edge.getBoundingClientRect().bottom - hr.top + 40;
    links.style.top = `${Math.min(top, hr.height - links.offsetHeight - 4)}px`;
  };
  placeCardLinks();
}

/** 10연 결과에서 하나를 크게. 배경을 누르면 다시 10개 */
async function focusResult(scene, r) {
  await readyCover(r.card);
  const f = document.createElement('div');
  f.className = 'op-focus';
  f.innerHTML = `<div class="holo-stage">${cardMarkup(r.card, { isNew: r.isNew, foil: FOIL[r.card.rank] })}</div>`;
  scene.appendChild(f);
  bindHolo(f.querySelector('.holo-card'), { follow: true });
  mountCardLinks(f, r.card);
  f.onclick = (e) => {
    if (e.target.closest('.holo-card, .card-links')) return;
    f.remove();
    placeCardLinks = () => {};
  };
}

function renderActions(results, kind, meta = null) {
  const box = $('ov-body').querySelector('.op-actions');
  if (!box) return;
  const scene = $('ov-body').querySelector('.op-scene');
  const gain = results.reduce((s, r) => s + r.gain, 0);
  if (kind === 'ten' || kind === 'bulk') {
    const newN = results.filter((r) => r.isNew).length;
    const title =
      kind === 'ten'
        ? `10연속 결과 · NEW ${newN}개 · +${gain}p`
        : `${meta.count}연속 ${results.length.toLocaleString('ko-KR')}장 · NEW ${newN} · -${meta.cost.toLocaleString('ko-KR')}p · +${gain}p`;
    const again =
      kind === 'ten'
        ? `<button type="button" class="primary wide" data-act="again-ten">${btnHtml(ICON.again, '10연속 한번 더')}</button>`
        : S.pt >= meta.cost
          ? `<button type="button" class="primary wide" data-act="again-bulk">${btnHtml(ICON.again, `${meta.count}연속 한번 더 · ${meta.cost.toLocaleString('ko-KR')}p`)}</button>`
          : `<button type="button" class="wide" disabled>${meta.count}연속 · ${(meta.cost - S.pt).toLocaleString('ko-KR')}p 부족</button>`;
    box.innerHTML = `
      <p class="op-note">${title}</p>
      <div class="actions">${again}</div>`;
    const grid = scene.querySelector('.op-grid, .bulk-grid');
    if (grid) {
      grid.onclick = (e) => {
        const cell = e.target.closest('.cell, .bulk-cell');
        if (!cell) return;
        const i = cell.dataset.i != null ? Number(cell.dataset.i) : [...grid.children].indexOf(cell);
        focusResult(scene, results[i]);
      };
    }
  } else {
    const { card, isNew } = results[0];
    const note = kind === 'detail' ? `보유 ×${S.owned[card.id] || 0}` : `${isNew ? 'NEW · ' : ''}+${gain}p`;
    const tail =
      kind === 'detail'
        ? `<button type="button" class="wide" data-act="close">${btnHtml(ICON.close, '닫기')}</button>`
        : `<button type="button" class="primary wide" data-act="again-one">${btnHtml(ICON.again, '한번 더')}</button>`;
    box.innerHTML = `
      <p class="op-note">${note}</p>
      <div class="actions">${tail}</div>`;
    mountCardLinks(scene, card);
  }
  box.onclick = (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    closeOverlay();
    if (act === 'again-one') pullOne(true);
    else if (act === 'again-ten') pullTen(true);
    else if (act === 'again-bulk') pullBulk(meta.count, meta.cost, true);
  };
}

function closeOverlay() {
  if (opening) {
    opening.abort();
    opening = null;
  }
  fx.clear();
  const ov = $('overlay');
  ov.hidden = true;
  ov.classList.remove('opening');
  ov.querySelectorAll('.op-rk, .op-ring, .op-flash').forEach((n) => n.remove());
  $('op-fx').className = 'op-fx';
  $('ov-body').innerHTML = '';
  $('op-stage').hidden = true;
  $('op-stage').classList.remove('dim');
  placeCardLinks = () => {};
  document.body.classList.remove('lock');
  homeMachine();
  paintChrome();
  setTimeout(flushAchToast);
  if (view === 'gacha') {
    paintPacks();
    paintOdds();
  }
  if (view === 'zukan') paintZukan(true);
  if (view === 'ach') paintAch();
  paintFinder();
}

const norm = (s) => s.toLowerCase().replace(/[\s@·._-]/g, '');

function paintFinder() {
  const fmt = (n) => n.toLocaleString('ko-KR');
  $('finder-sub').textContent = CH.length
    ? `목록에 있는 곡 ${fmt(CH.length)}곡 중에서 검색해 보세요.`
    : '아직 곡 목록이 없어요. 목록을 넣으면 여기서 찾을 수 있어요.';
  const q = norm($('fq').value || '');
  if (!q || !CH.length) {
    $('finder-list').innerHTML = '';
    return;
  }
  const hits = CH.filter((c) => norm(c.name).includes(q) || (c.artist && norm(c.artist).includes(q)));
  if (!hits.length) {
    $('finder-list').innerHTML = '<li class="none">목록에 없어요.</li>';
    return;
  }
  $('finder-list').innerHTML =
    hits
      .slice(0, 8)
      .map((c) => {
        const owned = !!S.owned[c.id];
        return `
      <li>
        <img alt="" src="${coverSrc(c)}" data-fb="${c._fb}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        <div class="who">
          <strong>${escapeText(c.name)}</strong>
          <span>${escapeText(c.artist || '아티스트 미상')} · 청취지수 ${c._listenText} · ${c._packName}</span>
        </div>
        <span class="tag" style="background:${(FOIL[c.rank] || FOIL.N).foil}">${c.rank}</span>
        ${owned ? `<button type="button" class="own" data-id="${c.id}">보기</button>` : '<span class="own">미보유</span>'}
      </li>`;
      })
      .join('') + (hits.length > 8 ? `<li class="none">외 ${fmt(hits.length - 8)}곡 더 있어요. 제목을 더 입력해 보세요.</li>` : '');
}

function escapeText(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

let zLimit = Z_PAGE;
const zMoreObserver = new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting)) {
    zLimit += Z_PAGE;
    paintZukan(true);
  }
}, { rootMargin: '600px' });

let zPack = 'all';
let zRank = 'all';
const fmt = (n) => n.toLocaleString('ko-KR');
const pctOf = (a, b) => (b ? Math.floor((a / b) * 100) : 0);
const ranksHighFirst = () => [...RANK_KEYS].sort((a, b) => rankIdx(b) - rankIdx(a));

const LIST_COLORS = ['#1db954', '#e91429', '#3ea6ff', '#f59b23', '#8e44ec', '#00a3a3', '#e8002d'];

function myLists() {
  if (!Array.isArray(S.lists)) S.lists = [];
  S.lists = S.lists.filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string' && Array.isArray(l.ids));
  return S.lists;
}

function currentList() {
  return myLists().find((l) => l.id === zList) || null;
}

function paintZChips() {
  const mine = zMode === 'mine';
  $('z-rank').hidden = mine;
  if (mine) {
    $('z-pack').setAttribute('aria-label', '내 분류');
    $('z-pack').innerHTML =
      `<button type="button" class="z-plus" data-znew="1" aria-label="새 분류 만들기">+</button>` +
      myLists()
        .map(
          (l, i) =>
            `<button type="button" data-zlist="${l.id}" aria-pressed="${zList === l.id}" style="--cc:${LIST_COLORS[i % LIST_COLORS.length]}">${escapeText(l.name)}<small>${fmt(l.ids.length)}</small></button>`,
        )
        .join('');
    return;
  }
  $('z-pack').setAttribute('aria-label', '장르');
  const inPack = (c, k) => k === 'all' || c.pack === k;
  const inRank = (c, k) => k === 'all' || c.rank === k;
  const chip = (attr, key, label, list, on, style = '') => {
    const own = ownedCount(list);
    return `<button type="button" data-${attr}="${key}" aria-pressed="${on}"${style}>
      ${label}<small>${fmt(own)}/${fmt(list.length)}</small></button>`;
  };
  $('z-pack').innerHTML = PACKS.map((p) =>
    chip('zpack', p.key, p.key === 'all' ? '전체 장르' : p.name, CH.filter((c) => inPack(c, p.key) && inRank(c, zRank)), zPack === p.key, ` style="--cc:${p.color}"`),
  ).join('');
  $('z-rank').innerHTML = ['all', ...ranksHighFirst()]
    .map((k) =>
      chip('zrank', k, k === 'all' ? '전체 랭크' : k, CH.filter((c) => inPack(c, zPack) && inRank(c, k)), zRank === k,
        k === 'all' ? '' : ` style="--cc:${RANK_UI[k] || '#555'}"`),
    )
    .join('');
}

function paintAddHits() {
  const box = $('z-add-list');
  if (!box) return;
  const list = currentList();
  const q = norm($('z-add-q')?.value || '');
  if (!q) {
    box.innerHTML = '<p class="z-empty">곡 제목이나 아티스트를 입력하면 목록에서 찾아 넣을 수 있어요.</p>';
    return;
  }
  const hits = CH.filter((c) => norm(c.name).includes(q) || (c.artist && norm(c.artist).includes(q))).slice(0, 8);
  if (!hits.length) {
    box.innerHTML = '<p class="z-empty">목록에 없는 곡이에요.</p>';
    return;
  }
  const have = new Set(list?.ids || []);
  box.innerHTML = hits
    .map((c) => {
      const on = have.has(c.id);
      return `<div class="z-add-hit">
        <img alt="" src="${coverSrc(c)}" data-fb="${c._fb}" decoding="async" referrerpolicy="no-referrer" />
        <div class="who"><strong>${escapeText(c.name)}</strong><span>${escapeText(c._packName)} · ${c.rank}</span></div>
        <button type="button" data-zput="${c.id}" ${on ? 'disabled' : ''}>${on ? '추가됨' : '추가'}</button>
      </div>`;
    })
    .join('');
}

function paintMine() {
  const lists = myLists();
  const list = currentList();
  if (list && CH.length) {
    const next = list.ids.filter((id) => byId[id]);
    if (next.length !== list.ids.length) {
      list.ids = next;
      save();
    }
  }
  const host = $('z-mine');
  host.hidden = false;
  host.className = 'z-mine';
  const draft = $('z-new-name')?.value ?? '';
  const query = $('z-add-q')?.value ?? '';
  const typingNew = document.activeElement?.id === 'z-new-name';
  const typingAdd = document.activeElement?.id === 'z-add-q';
  $('zq').placeholder = list ? '이 분류 안에서 검색' : '모은 곡 검색';
  host.innerHTML = `
    ${
      zCreating
        ? `<form class="z-mine-form" id="z-new-form">
            <input id="z-new-name" maxlength="20" placeholder="분류 이름" autocomplete="off" enterkeyhint="done" />
            <button type="submit">만들기</button>
          </form>`
        : ''
    }
    ${
      list
        ? `<div class="z-mine-bar">
            <b>${escapeText(list.name)}</b>
            <div class="z-mine-actions">
              <button type="button" class="is-add" data-zadd="1">${zAdding ? '닫기' : '곡 추가'}</button>
              <button type="button" data-zrename="1">이름</button>
              <button type="button" data-zdel="1">삭제</button>
            </div>
          </div>`
        : ''
    }
    ${
      list && zAdding
        ? `<div class="z-add">
            <input id="z-add-q" type="search" placeholder="추가할 곡 검색" autocomplete="off" enterkeyhint="search" />
            <div id="z-add-list"></div>
          </div>`
        : ''
    }`;
  if (zCreating) {
    const input = $('z-new-name');
    input.value = draft;
    if (typingNew) input.focus();
  }
  if (list && zAdding) {
    const input = $('z-add-q');
    input.value = query;
    if (typingAdd) input.focus();
    paintAddHits();
  }

  const q = ($('zq').value || '').trim().toLowerCase();
  if (!list) {
    zMoreObserver.disconnect();
    $('zukan-progress').textContent = lists.length
      ? `내 분류 ${fmt(lists.length)}개`
      : '나만의 분류를 만들어 보세요';
    $('zukan-grid').innerHTML = `<p class="z-empty">${lists.length ? '위에서 분류를 골라 주세요.' : '+ 를 눌러 첫 분류를 만들어 보세요.'}</p>`;
    return;
  }
  let members = list.ids.map((id) => byId[id]).filter(Boolean);
  const ownedIn = members.filter((c) => S.owned[c.id]).length;
  if (q) members = members.filter((c) => c.name.toLowerCase().includes(q) || (c.artist && c.artist.toLowerCase().includes(q)));
  $('zukan-progress').textContent = `${list.name} ${fmt(list.ids.length)}곡 · 보유 ${fmt(ownedIn)}`;
  if (!members.length) {
    zMoreObserver.disconnect();
    $('zukan-grid').innerHTML = `<p class="z-empty">${q ? '이 분류에서 그 곡은 없어요.' : '아직 비어 있어요. 곡 추가를 눌러 넣어 보세요.'}</p>`;
    return;
  }
  const rest = members.length - zLimit;
  zMoreObserver.disconnect();
  $('zukan-grid').innerHTML =
    members
      .slice(0, zLimit)
      .map((c) => {
        const owned = !!S.owned[c.id];
        const foil = FOIL[c.rank] || FOIL.N;
        return `<div class="mini ${owned ? '' : 'locked'}" data-id="${c.id}" role="button" tabindex="0">
          <div class="thumb">
            <img alt="" src="${coverSrc(c)}" data-fb="${c._fb}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
            <span class="badge" style="background:${foil.foil}">${c.rank}</span>
            <button type="button" class="kick" data-zdrop="${c.id}" aria-label="${escapeText(c.name)} 빼기">×</button>
          </div>
          <div class="body">
            <strong>${escapeText(c.name)}</strong>
            <span>${owned ? `${formatCount(c.listens)} · 보유` : `미보유 · ${escapeText(c.artist || c._packName)}`}</span>
          </div>
        </div>`;
      })
      .join('') + (rest > 0 ? `<button type="button" class="z-more" id="z-more">더 보기 (${fmt(rest)}곡 남음)</button>` : '');
  if (rest > 0) zMoreObserver.observe($('z-more'));
}

function paintZukan(keep = false) {
  if (!keep) zLimit = Z_PAGE;
  if (zMode !== 'mine') {
    zCreating = false;
    zAdding = false;
    $('zq').placeholder = '모은 곡 검색';
    $('z-mine').hidden = true;
  }
  paintZChips();
  if (zMode === 'mine') {
    paintMine();
    return;
  }
  const q = ($('zq').value || '').trim().toLowerCase();
  let list = CH.filter((c) => (zPack === 'all' || c.pack === zPack) && (zRank === 'all' || c.rank === zRank));
  const scopeOwned = ownedCount(list);
  const scopeTotal = list.length;
  if (zMode === 'own') list = list.filter((c) => S.owned[c.id]);
  if (zMode === 'fav') list = list.filter((c) => S.fav[c.id]);
  if (q) list = list.filter((c) => c.name.toLowerCase().includes(q));
  const byRank = zRank === 'all';
  list.sort((a, b) => {
    if (byRank && a.rank !== b.rank) return rankIdx(b.rank) - rankIdx(a.rank);
    const af = S.fav[a.id] ? 1 : 0;
    const bf = S.fav[b.id] ? 1 : 0;
    if (af !== bf) return bf - af;
    return a.no - b.no;
  });
  const rankCount = {};
  if (byRank) for (const c of list) rankCount[c.rank] = (rankCount[c.rank] || 0) + 1;

  const scoped = zPack !== 'all' || zRank !== 'all';
  const scopeName = [zPack !== 'all' && PACKS.find((p) => p.key === zPack)?.name, zRank !== 'all' && zRank]
    .filter(Boolean)
    .join(' · ');
  $('zukan-progress').textContent = scoped
    ? `${scopeName} ${fmt(scopeOwned)} / ${fmt(scopeTotal)} (${pctOf(scopeOwned, scopeTotal)}%) · 전체 도감 ${fmt(uniqueOwned())} / ${fmt(CH.length)}`
    : `도감 ${fmt(uniqueOwned())} / ${fmt(CH.length)} · ${fmt(S.pulls)}회 뽑음`;
  if (!list.length) {
    zMoreObserver.disconnect();
    $('zukan-grid').innerHTML = `<p class="z-empty">${zMode === 'own' ? '아직 이 분류에서 모은 곡이 없어요.' : '해당하는 곡이 없어요.'}</p>`;
    return;
  }
  const rest = list.length - zLimit;
  zMoreObserver.disconnect();
  $('zukan-grid').innerHTML =
    list
      .slice(0, zLimit)
      .map((c, i, arr) => {
      const owned = !!S.owned[c.id];
      const foil = FOIL[c.rank] || FOIL.N;
      const head =
        byRank && (i === 0 || arr[i - 1].rank !== c.rank)
          ? `<h3 class="z-sec" style="--rc:${RANK_UI[c.rank]}"><b>${c.rank}</b> ${RANK_TITLE[c.rank]} <small>${fmt(rankCount[c.rank])}곡</small></h3>`
          : '';
      return `${head}
      <button type="button" class="mini ${owned ? '' : 'locked'}" data-id="${c.id}">
        <div class="thumb">
          <img alt="" src="${coverSrc(c)}" data-fb="${c._fb}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
          <span class="badge" style="background:${foil.foil}">${c.rank}</span>
        </div>
        <div class="body">
          <strong>${owned ? c.name : '???'}</strong>
          <span>${owned ? `청취지수 ${formatCount(c.listens)} · ×${S.owned[c.id]}` : `${escapeText(c.artist || c._packName)}`}</span>
        </div>
      </button>`;
      })
      .join('') + (rest > 0 ? `<button type="button" class="z-more" id="z-more">더 보기 (${fmt(rest)}곡 남음)</button>` : '');
  if (rest > 0) zMoreObserver.observe($('z-more'));
}

const RANK_UI = { N: '#7d838c', R: '#1a73e8', SR: '#8e44ec', SSR: '#d99a00', UR: '#e8002d', LR: '#c2185b' };
const RANK_TITLE = { N: '노멀', R: '레어', SR: '슈퍼 레어', SSR: '스페셜', UR: '울트라', LR: '레전드' };

/** 목표 수(goal)와 현재 수(have)로 진행도를 갖는 업적. reward 는 처음 달성할 때 한 번 주는 포인트 */
const goalAch = (id, title, desc, have, goal, reward) => ({
  id,
  title,
  desc,
  have: Math.min(have, goal),
  goal,
  done: goal > 0 && have >= goal,
  reward,
});

/** 보상은 모두 100p 단위, 최소 100p */
const hundreds = (p) => Math.max(100, Math.round(p / 100) * 100);

/** 모아야 하는 인원수에 따른 보상. 인원이 늘수록 가파르게 오른다 */
function countReward(goal) {
  if (goal <= 300) return 100;
  if (goal <= 1000) return 200;
  if (goal <= 2500) return 500;
  if (goal <= 5000) return 900;
  if (goal <= 8000) return 1700;
  return 2700;
}

/** 같은 인원이어도 높은 랭크일수록 보상이 크다 */
function rankReward(rank, goal, total) {
  const tier = { N: 1, R: 2, SR: 3, SSR: 5, UR: 8, LR: 12 }[rank] || 1;
  const ratio = total ? goal / total : 1;
  const base = goal <= 1 ? 13 : ratio <= 0.26 ? 33 : ratio <= 0.51 ? 73 : 167;
  return hundreds(base * tier);
}

/** 지명해서 모으는 세트. 높은 랭크 멤버가 많을수록 보상이 크다 */
function setReward(members) {
  const pay = { N: 35, R: 70, SR: 123, SSR: 210, UR: 350, LR: 560 };
  return hundreds(175 + members.reduce((sum, c) => sum + (pay[c.rank] || 35), 0));
}

function achGroups() {
  const all = uniqueOwned();
  const packs = PACKS.filter((p) => p.cost);
  const dex = [
    [20, '수집가', '도감 20곡'],
    [100, '컬렉터', '도감 100곡'],
    [1000, '음악 백과사전', '도감 1,000곡'],
    [2500, '대형 수집가', '도감 2,500곡'],
    [5000, '아카이버', '도감 5,000곡'],
    [8000, '사운드 데이터베이스', '도감 8,000곡'],
  ];
  const base = [
    goalAch('ten', '연차 해금', '10연속 해금', S.ten ? 1 : 0, 1, 100),
    goalAch('genres', '장르 마스터', '장르 머신 전부 해금', packs.filter((p) => S.packs.includes(p.key)).length, packs.length, 100),
    goalAch('pull-10', '첫 발걸음', '10회 뽑기', S.pulls, 10, 100),
    goalAch('pull-50', '가챠 중독', '50회 뽑기', S.pulls, 50, 100),
    goalAch('pull-300', '가챠 폐인', '300회 뽑기', S.pulls, 300, 100),
    goalAch('pull-1000', '가챠 헌터', '1,000회 뽑기', S.pulls, 1000, 300),
    goalAch('pull-3000', '가챠 전설', '3,000회 뽑기', S.pulls, 3000, 700),
    goalAch('pull-10000', '가챠 신화', '10,000회 뽑기', S.pulls, 10000, 1700),
    ...dex
      .filter(([n]) => n < CH.length)
      .map(([n, title, desc]) => goalAch(`dex-${n}`, title, desc, all, n, countReward(n))),
    ...(CH.length ? [goalAch('dex-all', '완전 정복', '목록에 있는 곡을 전부 모으기', all, CH.length, 10000000)] : []),
  ];

  const genre = packs.map((p) => {
    const pool = POOLS[p.key] || [];
    const own = ownedCount(pool);
    const top = pool.filter((c) => rankIdx(c.rank) >= rankIdx('SSR'));
    const intro = Math.min(10, pool.length);
    const items = [
      goalAch(`genre-${p.key}-in`, `${p.name} 입문`, `${p.name} 곡 ${fmt(intro)}곡 모으기`, own, intro, countReward(intro)),
      goalAch(`genre-${p.key}-half`, `${p.name} 마니아`, `${p.name} 절반 모으기`, own, Math.ceil(pool.length / 2), countReward(Math.ceil(pool.length / 2))),
      goalAch(`genre-${p.key}-all`, `${p.name} 정복`, `${p.name} 전부 모으기`, own, pool.length, countReward(pool.length)),
    ];
    if (top.length) items.splice(1, 0, goalAch(`genre-${p.key}-ace`, `${p.name} 에이스`, `${p.name}에서 SSR 랭크 이상 1개`, ownedCount(top), 1, 100));
    return { title: p.name, color: p.color, own, total: pool.length, items: items.filter((a) => a.goal > 0) };
  }).filter((g) => g.items.length);

  const rank = ranksHighFirst().map((k) => {
    const pool = CH.filter((c) => c.rank === k);
    const own = ownedCount(pool);
    const name = RANK_TITLE[k] || k;
    // 목표 수는 명단이 바뀌면 달라지므로 id 는 단계 이름으로 둔다 (예전 저장의 rank-LR-5 같은 id 는 legacyRankClaims 로 맞춘다)
    const steps = [
      ['first', `첫 ${k}`, `${k} 1개 획득`, 1],
      ['quarter', `${name} 수집가`, `${k} 25% 모으기`, Math.ceil(pool.length * 0.25)],
      ['half', `${name} 마스터`, `${k} 절반 모으기`, Math.ceil(pool.length / 2)],
      ['all', `${k} 컴플리트`, `${k} 전부 모으기`, pool.length],
    ];
    const seen = new Set();
    const items = steps
      .filter(([, , , g]) => g > 0 && g <= pool.length && !seen.has(g) && seen.add(g))
      .map(([step, t, d, g]) => goalAch(`rank-${k}-${step}`, t, d, own, g, rankReward(k, g, pool.length)));
    return { title: k, color: RANK_UI[k] || '#555', foil: (FOIL[k] || FOIL.N).foil, own, total: pool.length, items };
  }).filter((g) => g.items.length);

  const sets = packs
    .map((p) => {
      const built = SETS.filter((s) => s.genre === p.key)
        .map((s) => ({
          ...s,
          found: s.members.flatMap((m) => {
            const ch = byId[m.id];
            return ch ? [{ ch, label: m.label }] : [];
          }),
        }))
        .filter((s) => s.found.length >= 2);
      if (!built.length) return null;
      const uniq = [...new Map(built.flatMap((s) => s.found.map((m) => [m.ch.id, m.ch]))).values()];
      return {
        title: p.name,
        color: p.color,
        own: uniq.filter((c) => S.owned[c.id]).length,
        total: uniq.length,
        items: built.map((s) =>
          goalAch(
            `set-${s.id}`,
            s.title,
            s.found.map((m) => m.label).join(' · '),
            s.found.filter((m) => S.owned[m.ch.id]).length,
            s.found.length,
            setReward(s.found.map((m) => m.ch)),
          ),
        ),
      };
    })
    .filter(Boolean);

  return { base, genre, rank, sets };
}

function flattenAch(g) {
  return [...g.base, ...g.genre.flatMap((x) => x.items), ...g.rank.flatMap((x) => x.items), ...g.sets.flatMap((x) => x.items)];
}

/**
 * 예전 저장의 랭크 업적 id(rank-LR-5 처럼 목표 수)를 지금 단계 id(rank-LR-half)로 바꾼 집합.
 * 목표 수가 지금 명단의 몇 % 인지로 단계를 가린다.
 */
function legacyRankClaims() {
  const out = new Set();
  const total = {};
  for (const c of CH) total[c.rank] = (total[c.rank] || 0) + 1;
  for (const id of Object.keys(S.claimed)) {
    const m = /^rank-([A-Z]+)-(\d+)$/.exec(id);
    if (!m || !total[m[1]]) continue;
    const g = Number(m[2]);
    const r = g / total[m[1]];
    out.add(`rank-${m[1]}-${g === 1 ? 'first' : r <= 0.375 ? 'quarter' : r <= 0.75 ? 'half' : 'all'}`);
  }
  return out;
}

/** 아직 보상을 안 준 달성 업적에 포인트를 넣는다. 같은 업적은 한 번만 */
function grantNewAch() {
  if (!CH.length) return 0;
  if (!S.claimed) S.claimed = {};
  if (S.claimed['dex-all']) S.dup = 1;
  const g = achGroups();
  const legacy = legacyRankClaims();
  const got = [];
  for (const a of flattenAch(g)) {
    if (!a.done || S.claimed[a.id]) continue;
    S.claimed[a.id] = 1;
    if (!legacy.has(a.id)) got.push(a);
  }
  if (!got.length) return 0;
  const gain = got.reduce((s, a) => s + a.reward, 0);
  S.pt += gain;
  if (S.claimed['dex-all']) S.dup = 1;
  achQueue.push(...got);
  setTimeout(flushAchToast);
  return gain;
}

const achQueue = [];
let toastBusy = false;

/** 뽑기 연출이 끝난 뒤에 띄워야 결과를 미리 알려 주지 않는다 */
function flushAchToast() {
  if (toastBusy || opening || !achQueue.length) return;
  const list = achQueue.length > 3 ? achQueue.splice(0) : achQueue.splice(0, 1);
  const gain = list.reduce((s, a) => s + a.reward, 0);
  const title = list.length > 1 ? `업적 ${fmt(list.length)}개 달성` : list[0].title;
  const el = document.createElement('div');
  el.className = 'ach-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<small>업적 달성</small><b>${escapeText(title)}</b><em>+${fmt(gain)}p</em>`;
  document.body.appendChild(el);
  toastBusy = true;
  sfx.play('pop', { rate: 1.35, gain: 0.8 });
  setTimeout(() => el.classList.add('out'), 2200);
  setTimeout(() => {
    el.remove();
    toastBusy = false;
    flushAchToast();
  }, 2500);
}

function achRow(a) {
  const bar = a.goal > 1 ? `<i class="ach-bar"><i style="width:${pctOf(a.have, a.goal)}%"></i></i><em>${fmt(a.have)} / ${fmt(a.goal)}</em>` : '';
  return `
    <article class="ach${a.done ? ' is-done' : ''}">
      <div><b>${escapeText(a.title)}</b><small>${escapeText(a.desc)}</small>${bar}</div>
      <span class="ach-side"><b class="ach-pay">+${fmt(a.reward)}p</b><span class="${a.done ? 'done' : ''}">${a.done ? '달성' : '미달성'}</span></span>
    </article>`;
}

let achTab = 'base';

function paintAch() {
  const g = achGroups();
  const list = flattenAch(g);
  const count = (items) => `${items.filter((a) => a.done).length}/${items.length}`;
  const tabs = [
    ['base', '기본', g.base],
    ['genre', '장르별', g.genre.flatMap((x) => x.items)],
    ['rank', '랭크별', g.rank.flatMap((x) => x.items)],
    ['sets', '세트', g.sets.flatMap((x) => x.items)],
  ];
  const section = (s) => `
    <section class="ach-sec" style="--cc:${s.color}">
      <h3>${s.foil ? `<span class="tag" style="background:${s.foil}">${s.title}</span>` : escapeText(s.title)}
        <small>도감 ${fmt(s.own)} / ${fmt(s.total)} · 업적 ${count(s.items)}</small></h3>
      ${s.items.map(achRow).join('')}
    </section>`;
  $('ach-list').innerHTML = `
    <p class="ach-total">업적 ${count(list)} 달성</p>
    <div class="z-mode ach-tabs" role="group" aria-label="업적 분류">
      ${tabs.map(([k, label, items]) => `<button type="button" data-atab="${k}" aria-pressed="${achTab === k}">${label} <small>${count(items)}</small></button>`).join('')}
    </div>
    ${achTab === 'base' ? g.base.map(achRow).join('') : (g[achTab] || []).map(section).join('')}`;
}

$('packs').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pack]');
  if (!btn) return;
  const key = btn.dataset.pack;
  if (!S.packs.includes(key)) {
    unlockPack(key);
    return;
  }
  S.pack = key;
  save();
});

$('pull1').onclick = () => pullOne();
$('pack').onclick = () => pullOne();
$('pull-ren').onclick = () => pullTen();
$('pull-50').onclick = () => pullBulk(50, 1000);
$('pull-500').onclick = () => pullBulk(500, 10000);
$('ov-close').onclick = () => !opening && closeOverlay();
$('op-skip').onclick = () => opening?.skip();
$('fx-tog').onclick = () => {
  const i = FX_MODES.findIndex((m) => m.key === S.fx);
  S.fx = FX_MODES[(i + 1) % FX_MODES.length].key;
  save();
};
$('snd-tog').onclick = () => {
  S.snd = !S.snd;
  sfx.setMuted(!S.snd);
  save();
};
for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) {
  addEventListener(type, sfx.unlock, { capture: true, passive: true });
}
$('nav-gacha').onclick = () => setView('gacha');
$('logo').onclick = () => $('nav-gacha').click();
$('nav-zukan').onclick = () => setView('zukan');
$('nav-ach').onclick = () => setView('ach');
$('nav-search').onclick = () => setView('search');
$('zq').oninput = () => paintZukan();
$('fq').oninput = () => paintFinder();
$('finder-list').onclick = (e) => {
  const btn = e.target.closest('button[data-id]');
  const ch = btn && byId[btn.dataset.id];
  if (ch && !overlayOpen()) showDetail(ch);
};
$('z-mode').onclick = (e) => {
  const btn = e.target.closest('[data-zmode]');
  if (!btn) return;
  zMode = btn.dataset.zmode;
  if (zMode === 'mine' && !currentList() && myLists()[0]) zList = myLists()[0].id;
  for (const b of $('z-mode').querySelectorAll('[data-zmode]')) {
    b.setAttribute('aria-pressed', String(b === btn));
  }
  paintZukan();
};
$('z-pack').onclick = (e) => {
  const made = e.target.closest('[data-znew]');
  if (made) {
    zCreating = !zCreating;
    zAdding = false;
    paintZukan(true);
    $('z-new-name')?.focus();
    return;
  }
  const mine = e.target.closest('[data-zlist]');
  if (mine) {
    zList = mine.dataset.zlist;
    zCreating = false;
    zAdding = false;
    paintZukan();
    return;
  }
  const btn = e.target.closest('[data-zpack]');
  if (!btn) return;
  zPack = btn.dataset.zpack;
  paintZukan();
};
$('z-mine').onclick = (e) => {
  const list = currentList();
  if (e.target.closest('[data-zadd]')) {
    zAdding = !zAdding;
    zCreating = false;
    paintZukan(true);
    if (zAdding) $('z-add-q')?.focus();
    return;
  }
  if (e.target.closest('[data-zrename]') && list) {
    const name = prompt('분류 이름', list.name);
    if (name == null) return;
    const next = name.trim().slice(0, 20);
    if (!next) return;
    list.name = next;
    save();
    paintZukan(true);
    return;
  }
  if (e.target.closest('[data-zdel]') && list) {
    if (!confirm(`「${list.name}」 분류를 지울까요? 곡 기록은 그대로예요.`)) return;
    S.lists = myLists().filter((l) => l.id !== list.id);
    zList = S.lists[0]?.id || null;
    zAdding = false;
    save();
    paintZukan();
    return;
  }
  const put = e.target.closest('[data-zput]');
  if (put && list && !list.ids.includes(put.dataset.zput)) {
    list.ids.push(put.dataset.zput);
    save();
    paintZukan(true);
  }
};
$('z-mine').oninput = (e) => {
  if (e.target.id === 'z-add-q') paintAddHits();
};
$('z-mine').onsubmit = (e) => {
  e.preventDefault();
  const name = ($('z-new-name')?.value || '').trim().slice(0, 20);
  if (!name) return;
  const list = { id: `l${Date.now().toString(36)}`, name, ids: [] };
  S.lists = [...myLists(), list];
  zList = list.id;
  zCreating = false;
  zAdding = true;
  save();
  paintZukan();
  $('z-add-q')?.focus();
};
$('z-rank').onclick = (e) => {
  const btn = e.target.closest('[data-zrank]');
  if (!btn) return;
  zRank = btn.dataset.zrank;
  paintZukan();
};
$('ach-list').onclick = (e) => {
  const btn = e.target.closest('[data-atab]');
  if (!btn) return;
  achTab = btn.dataset.atab;
  paintAch();
};
$('zukan-grid').onclick = (e) => {
  if (e.target.closest('#z-more')) {
    zLimit += Z_PAGE;
    paintZukan(true);
    return;
  }
  const drop = e.target.closest('[data-zdrop]');
  if (drop) {
    const list = currentList();
    if (list) {
      list.ids = list.ids.filter((id) => id !== drop.dataset.zdrop);
      save();
      paintZukan(true);
    }
    return;
  }
  const btn = e.target.closest('[data-id]');
  if (!btn) return;
  const ch = byId[btn.dataset.id];
  if (ch && (S.owned[ch.id] || zMode === 'mine')) showDetail(ch);
};
$('reset').onclick = () => {
  if (!confirm('이 기기의 가챠 기록을 모두 지울까요?')) return;
  S = resetSave();
  save();
  paintZukan();
  paintAch();
};
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !overlayOpen()) return;
  if (opening) opening.skip();
  else closeOverlay();
});

new IntersectionObserver(([e]) => {
  $('pack').classList.toggle('is-off', !e.isIntersecting);
  m3d?.setVisible(e.isIntersecting || !!opening);
}, { threshold: 0.01 }).observe($('pack'));
addEventListener('resize', () => m3d?.resize());

paintPacks();
paintOdds();
paintChrome();
setView('gacha');
homeMachine();

fetch(`${import.meta.env.BASE_URL}data/tracks.json`)
  .then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  })
  .then((data) => {
    useData(data);
    grantNewAch();
    writeSave(S);
    setView(view);
    paintChrome();
    paintFinder();
    sfx.prefetch();
  })
  .catch((err) => {
    console.error('[data]', err);
    alert('곡 목록을 불러오지 못했습니다. 새로고침해 주세요.');
  });
