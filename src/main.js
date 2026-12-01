import './styles/app.css';
import {
  PACKS,
  DEFAULT_RANKS,
  FOIL,
  hydrateChannels,
  groupByRank,
  drawFrom,
  formatSubs,
  avatarUrl,
  channelUrl,
} from './lib/core.js';
import { loadSave, writeSave, resetSave } from './lib/storage.js';
import { bindHolo, cardMarkup } from './lib/holo.js';
import { packMarkup } from './lib/pack.js';
import { FxCanvas, RANK_COLOR, rankIdx } from './lib/fx.js';
import { runOpening } from './lib/opening.js';
import * as sfx from './lib/sfx.js';

const $ = (id) => document.getElementById(id);
const FX_MODES = [
  { key: 'all', label: '전부 보기' },
  { key: 'sr', label: 'SR 이상만' },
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
  CH = hydrateChannels(data).map((c) => ({
    ...c,
    _icon: avatarUrl(c),
    _subsText: formatSubs(c.subs),
    _packName: (PACKS.find((p) => p.key === c.pack) || PACKS[0]).name,
  }));
  byId = Object.fromEntries(CH.map((c) => [c.id, c]));
  POOLS = Object.fromEntries(PACKS.map((p) => [p.key, p.key === 'all' ? CH : CH.filter((c) => c.pack === p.key)]));
  GROUPS = Object.fromEntries(PACKS.map((p) => [p.key, groupByRank(POOLS[p.key])]));
}

const fx = new FxCanvas($('op-canvas'));

let S = loadSave();
if (!PACKS.some((p) => p.key === S.pack)) S.pack = 'all';
if (!FX_MODES.some((m) => m.key === S.fx)) S.fx = 'all';
sfx.setMuted(!S.snd);
let zMode = 'own';
let view = 'gacha';
let opening = null;
let homePackKey = null;

const currentPack = () => PACKS.find((p) => p.key === S.pack) || PACKS[0];
const ownedCount = (list) => list.filter((c) => S.owned[c.id]).length;
const uniqueOwned = () => ownedCount(CH);
const overlayOpen = () => !$('overlay').hidden;

function save() {
  writeSave(S);
  paintChrome();
  if (view === 'gacha') {
    paintPacks();
    paintOdds();
  }
}

function paintChrome() {
  $('pt').textContent = S.pt.toLocaleString('ko-KR');
  $('hud-pt').textContent = S.pt.toLocaleString('ko-KR');
  $('hud-z').textContent = uniqueOwned().toLocaleString('ko-KR');
  const next = nextUnlockCost();
  const pct = next ? Math.min(100, (S.pt / next) * 100) : 100;
  $('pt-line').style.width = `${pct}%`;
  $('pull-ren').disabled = !S.ten && S.pt < 150;
  $('pull-ren').textContent = S.ten ? '10연 뽑기' : '10연 (150pt 해금)';
  const mode = FX_MODES.find((m) => m.key === S.fx);
  $('fx-tog').innerHTML = `연출: <b>${mode.label}</b> ▸`;
  $('snd-tog').innerHTML = `소리: <b>${S.snd ? '켜짐' : '꺼짐'}</b>`;
  $('snd-tog').setAttribute('aria-pressed', String(!!S.snd));
}

function nextUnlockCost() {
  const costs = PACKS.filter((p) => p.cost && !S.packs.includes(p.key)).map((p) => p.cost);
  if (!S.ten) costs.push(150);
  return costs.length ? Math.min(...costs) : null;
}

function paintPacks() {
  $('packs').innerHTML = PACKS.map((p) => {
    const has = S.packs.includes(p.key);
    const pool = POOLS[p.key];
    const left = pool.length - ownedCount(pool);
    const sub = !has ? `🔒${p.cost}pt` : left ? `남은 ${left.toLocaleString('ko-KR')}명` : '✓ 완료';
    return `<button type="button" class="pack ${S.pack === p.key ? 'on' : ''} ${has ? '' : 'locked'}" data-pack="${p.key}"><span>${p.name}</span><small>${sub}</small></button>`;
  }).join('');
}

function paintOdds() {
  const pack = currentPack();
  const pool = POOLS[S.pack];
  $('pack-info').textContent = CH.length
    ? `${pack.name} 팩  ${ownedCount(pool).toLocaleString('ko-KR')} / ${pool.length.toLocaleString('ko-KR')}명`
    : '채널 정보를 불러오는 중…';
  $('odds').textContent = CH.length ? `배출률  ${RANK_KEYS.map((k) => `${k} ${RATES[k]}%`).join(' ／ ')}` : '';
  if (homePackKey !== pack.key) {
    homePackKey = pack.key;
    $('pack').innerHTML = packMarkup(pack, { hint: '탭해서 열기' });
    const pk = $('pack').querySelector('.pk');
    pk.classList.add('idle');
    bindHolo(pk);
  }
}

function setView(name) {
  view = name;
  $('view-gacha').hidden = name !== 'gacha';
  $('view-zukan').hidden = name !== 'zukan';
  $('view-ach').hidden = name !== 'ach';
  $('nav-gacha').classList.toggle('on', name === 'gacha');
  $('nav-zukan').classList.toggle('on', name === 'zukan');
  $('nav-ach').classList.toggle('on', name === 'ach');
  $('dock').classList.toggle('hidden-dock', name !== 'gacha');
  if (name === 'gacha') {
    paintPacks();
    paintOdds();
  }
  if (name === 'zukan') paintZukan();
  if (name === 'ach') paintAch();
}

function unlockPack(key) {
  const pack = PACKS.find((p) => p.key === key);
  if (!pack || S.packs.includes(key)) return;
  if (S.pt < pack.cost) {
    alert(`포인트가 ${pack.cost - S.pt}pt 부족합니다.`);
    return;
  }
  S.pt -= pack.cost;
  S.packs.push(key);
  S.pack = key;
  save();
}

function drawCard(rates = RATES, allowed = null) {
  const card = drawFrom(GROUPS[S.pack], rates, RANK_KEYS, Math.random, (c) => !S.owned[c.id] && (!allowed || allowed.has(c.rank)));
  if (!card) return null;
  const isNew = !S.owned[card.id];
  S.owned[card.id] = (S.owned[card.id] || 0) + 1;
  S.pulls += 1;
  const gain = PT_MAP[card.rank] || 2;
  S.pt += gain;
  if (!S.best || rankIdx(card.rank) > rankIdx(S.best)) S.best = card.rank;
  S.hist.unshift({ id: card.id, t: Date.now(), rank: card.rank, neu: isNew });
  return { card, isNew, gain };
}

function canPull() {
  if (!CH.length || opening || overlayOpen()) return false;
  if (!S.packs.includes(S.pack)) {
    alert('아직 해금되지 않은 팩입니다.');
    return false;
  }
  return true;
}

function pullOne() {
  if (!canPull()) return;
  const r = drawCard();
  if (!r) {
    alert(`「${currentPack().name}」팩의 유튜버를 모두 모았어요! 다른 팩을 열어 보세요.`);
    return;
  }
  save();
  startOpening([r], 'one');
}

function pullTen() {
  if (!canPull()) return;
  if (ownedCount(POOLS[S.pack]) >= POOLS[S.pack].length) {
    alert(`「${currentPack().name}」팩의 유튜버를 모두 모았어요! 다른 팩을 열어 보세요.`);
    return;
  }
  if (!S.ten) {
    if (S.pt < 150) {
      alert('10연 해금에 150pt가 필요합니다.');
      return;
    }
    if (!confirm('150pt로 10연을 해금할까요?')) return;
    S.pt -= 150;
    S.ten = true;
  }
  const results = [];
  for (let i = 0; i < 10; i++) {
    const r = drawCard();
    if (r) results.push(r);
  }
  save();
  if (results.length) startOpening(results, 'ten');
}

function pullGuaranteed(minKey, cost) {
  if (!canPull()) return;
  const idx = RANK_KEYS.indexOf(minKey);
  const allowed = new Set(RANK_KEYS.slice(0, idx + 1));
  const rates = Object.fromEntries(RANK_KEYS.map((k) => [k, allowed.has(k) ? RATES[k] : 0]));
  S.pt -= cost;
  const r = drawCard(rates, allowed);
  if (!r) {
    S.pt += cost;
    save();
    alert(`이 팩에는 아직 안 모은 ${minKey} 이상 유튜버가 없어요.`);
    return;
  }
  save();
  startOpening([r], 'one');
}

function openOverlay() {
  $('overlay').hidden = false;
  document.body.classList.add('lock');
}

function startOpening(results, kind) {
  openOverlay();
  const ov = $('overlay');
  ov.classList.add('opening');
  opening = runOpening({
    overlay: ov,
    body: $('ov-body'),
    fxLayer: $('op-fx'),
    fx,
    pack: currentPack(),
    results,
    cardHtml: (r) => cardMarkup(r.card, { isNew: r.isNew, foil: FOIL[r.card.rank] }),
    onFinish: () => {
      ov.classList.remove('opening');
      opening = null;
      renderActions(results, kind);
    },
  });
  const best = results.reduce((b, r) => Math.max(b, rankIdx(r.card.rank)), 0);
  if (S.fx === 'skip' || (S.fx === 'sr' && best < rankIdx('SR'))) opening.skip();
}

function showDetail(card) {
  openOverlay();
  const lv = rankIdx(card.rank);
  const fxl = $('op-fx');
  fxl.className = `op-fx c-${card.rank}`;
  fxl.style.setProperty('--lc', RANK_COLOR[card.rank]);
  fxl.style.setProperty('--lv', String(lv));
  $('ov-body').innerHTML = `
    <div class="op-scene"><div class="holo-stage">${cardMarkup(card, { foil: FOIL[card.rank] })}</div></div>
    <div class="op-actions"></div>`;
  bindHolo($('ov-body').querySelector('.holo-card'));
  renderActions([{ card, isNew: false, gain: 0 }], 'detail');
}

let placeCardLinks = () => {};
addEventListener('resize', () => placeCardLinks());

function renderActions(results, kind) {
  const box = $('ov-body').querySelector('.op-actions');
  if (!box) return;
  const gain = results.reduce((s, r) => s + r.gain, 0);
  if (kind === 'ten') {
    const newN = results.filter((r) => r.isNew).length;
    box.innerHTML = `
      <p class="op-note">10연 결과 · NEW ${newN}장 · +${gain}pt</p>
      <div class="actions">
        <button type="button" class="primary" data-act="again-ten">10연 한번 더</button>
        <button type="button" data-act="zukan">도감으로</button>
        <button type="button" data-act="close">닫기</button>
      </div>`;
  } else {
    const { card, isNew } = results[0];
    const url = channelUrl(card);
    const note = kind === 'detail' ? `보유 ×${S.owned[card.id] || 0}` : `${isNew ? 'NEW · ' : ''}+${gain}pt`;
    const tail =
      kind === 'detail'
        ? '<button type="button" data-act="close">닫기</button>'
        : '<button type="button" class="primary" data-act="again-one">한번 더</button><button type="button" data-act="zukan">도감으로</button>';
    box.innerHTML = `
      <p class="op-note">${note}</p>
      <div class="actions">${tail}</div>`;
    const scene = $('ov-body').querySelector('.op-scene');
    const links = document.createElement('div');
    links.className = 'card-links actions';
    links.innerHTML = `
      ${url ? `<a href="${url}" target="_blank" rel="noopener">채널 보기 ↗</a>` : ''}
      <button type="button" data-act="fav" data-id="${card.id}">${S.fav[card.id] ? '♥ 즐겨찾기됨' : '♡ 즐겨찾기'}</button>`;
    scene.appendChild(links);
    links.onclick = (e) => box.onclick(e);
    placeCardLinks = () => {
      const target = scene.querySelector('.op-cards, .holo-stage');
      if (!target || !links.isConnected) return;
      links.style.top = `${target.getBoundingClientRect().bottom - scene.getBoundingClientRect().top + 14}px`;
    };
    placeCardLinks();
  }
  box.onclick = (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'fav') {
      const id = btn.dataset.id;
      if (S.fav[id]) delete S.fav[id];
      else S.fav[id] = 1;
      save();
      if (S.fav[id]) sfx.play('fav');
      btn.textContent = S.fav[id] ? '♥ 즐겨찾기됨' : '♡ 즐겨찾기';
      return;
    }
    closeOverlay();
    if (act === 'again-one') pullOne();
    else if (act === 'again-ten') pullTen();
    else if (act === 'zukan') setView('zukan');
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
  placeCardLinks = () => {};
  document.body.classList.remove('lock');
  paintChrome();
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
    ? `명단에 있는 유튜버 ${fmt(CH.length)}명 중에서 검색해 보세요.`
    : '명단을 불러오는 중…';
  const q = norm($('fq').value || '');
  if (!q || !CH.length) {
    $('finder-list').innerHTML = '';
    return;
  }
  const hits = CH.filter((c) => norm(c.name).includes(q) || (c.handle && norm(c.handle).includes(q)));
  if (!hits.length) {
    $('finder-list').innerHTML = '<li class="none">명단에 없어요. 아래 버튼으로 추가를 요청해 주세요.</li>';
    return;
  }
  $('finder-list').innerHTML =
    hits
      .slice(0, 8)
      .map((c) => {
        const owned = !!S.owned[c.id];
        return `
      <li>
        <img alt="" src="${c._icon}" loading="lazy" referrerpolicy="no-referrer" />
        <div class="who">
          <strong>${escapeText(c.name)}</strong>
          <span>국내 #${fmt(c.no)} · 구독자 ${c._subsText} · ${c._packName}</span>
        </div>
        <span class="tag" style="background:${(FOIL[c.rank] || FOIL.N).foil}">${c.rank}</span>
        ${owned ? `<button type="button" class="own" data-id="${c.id}">보기</button>` : '<span class="own">미보유</span>'}
      </li>`;
      })
      .join('') + (hits.length > 8 ? `<li class="none">외 ${fmt(hits.length - 8)}명 더 있어요. 이름을 더 입력해 보세요.</li>` : '');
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

function paintZChips() {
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

function paintZukan(keep = false) {
  if (!keep) zLimit = Z_PAGE;
  paintZChips();
  const q = ($('zq').value || '').trim().toLowerCase();
  let list = CH.filter((c) => (zPack === 'all' || c.pack === zPack) && (zRank === 'all' || c.rank === zRank));
  const scopeOwned = ownedCount(list);
  const scopeTotal = list.length;
  if (zMode === 'own') list = list.filter((c) => S.owned[c.id]);
  if (zMode === 'fav') list = list.filter((c) => S.fav[c.id]);
  if (q) list = list.filter((c) => c.name.toLowerCase().includes(q));
  list.sort((a, b) => {
    const af = S.fav[a.id] ? 1 : 0;
    const bf = S.fav[b.id] ? 1 : 0;
    if (af !== bf) return bf - af;
    return a.no - b.no;
  });

  const scoped = zPack !== 'all' || zRank !== 'all';
  const scopeName = [zPack !== 'all' && PACKS.find((p) => p.key === zPack)?.name, zRank !== 'all' && zRank]
    .filter(Boolean)
    .join(' · ');
  $('zukan-progress').textContent = scoped
    ? `${scopeName} ${fmt(scopeOwned)} / ${fmt(scopeTotal)} (${pctOf(scopeOwned, scopeTotal)}%) · 전체 도감 ${fmt(uniqueOwned())} / ${fmt(CH.length)}`
    : `도감 ${fmt(uniqueOwned())} / ${fmt(CH.length)} · ${fmt(S.pulls)}회 뽑음`;
  if (!list.length) {
    zMoreObserver.disconnect();
    $('zukan-grid').innerHTML = `<p class="z-empty">${zMode === 'own' ? '아직 이 분류에서 모은 유튜버가 없어요.' : '해당하는 유튜버가 없어요.'}</p>`;
    return;
  }
  const rest = list.length - zLimit;
  zMoreObserver.disconnect();
  $('zukan-grid').innerHTML =
    list
      .slice(0, zLimit)
      .map((c) => {
      const owned = !!S.owned[c.id];
      const foil = FOIL[c.rank] || FOIL.N;
      return `
      <button type="button" class="mini ${owned ? '' : 'locked'}" data-id="${c.id}">
        <div class="thumb">
          <img alt="" src="${c._icon}" loading="lazy" referrerpolicy="no-referrer" />
          <span class="badge" style="background:${foil.foil}">${c.rank}</span>
        </div>
        <div class="body">
          <strong>${owned ? c.name : '???'}</strong>
          <span>${owned ? `${formatSubs(c.subs)} · ×${S.owned[c.id]}` : `#${fmt(c.no)} · ${c._packName}`}</span>
        </div>
      </button>`;
      })
      .join('') + (rest > 0 ? `<button type="button" class="z-more" id="z-more">더 보기 (${fmt(rest)}명 남음)</button>` : '');
  if (rest > 0) zMoreObserver.observe($('z-more'));
}

const RANK_UI = { N: '#7d838c', R: '#1a73e8', SR: '#8e44ec', SSR: '#d99a00', UR: '#e8002d', LR: '#c2185b' };
const RANK_TITLE = { N: '노멀', R: '레어', SR: '슈퍼 레어', SSR: '스페셜', UR: '울트라', LR: '레전드' };

/** 목표 수(goal)와 현재 수(have)로 진행도를 갖는 업적 */
const goalAch = (title, desc, have, goal) => ({ title, desc, have: Math.min(have, goal), goal, done: goal > 0 && have >= goal });

function achGroups() {
  const all = uniqueOwned();
  const packs = PACKS.filter((p) => p.cost);
  const base = [
    goalAch('첫 발걸음', '10회 뽑기', S.pulls, 10),
    goalAch('가챠 중독', '50회 뽑기', S.pulls, 50),
    goalAch('가챠 폐인', '300회 뽑기', S.pulls, 300),
    goalAch('수집가', '도감 20명', all, 20),
    goalAch('컬렉터', '도감 100명', all, 100),
    goalAch('유튜브 백과사전', '도감 1,000명', all, 1000),
    goalAch('장르 마스터', '장르 팩 전부 해금', packs.filter((p) => S.packs.includes(p.key)).length, packs.length),
    goalAch('연차 해금', '10연 해금', S.ten ? 1 : 0, 1),
  ];

  const genre = packs.map((p) => {
    const pool = POOLS[p.key];
    const own = ownedCount(pool);
    const top = pool.filter((c) => rankIdx(c.rank) >= rankIdx('SSR'));
    const items = [
      goalAch(`${p.name} 입문`, `${p.name} 유튜버 ${Math.min(10, pool.length)}명 모으기`, own, Math.min(10, pool.length)),
      goalAch(`${p.name} 마니아`, `${p.name} 절반 모으기`, own, Math.ceil(pool.length / 2)),
      goalAch(`${p.name} 정복`, `${p.name} 전부 모으기`, own, pool.length),
    ];
    if (top.length) items.splice(1, 0, goalAch(`${p.name} 에이스`, `${p.name}에서 SSR 이상 1장`, ownedCount(top), 1));
    return { title: p.name, color: p.color, own, total: pool.length, items };
  });

  const rank = ranksHighFirst().map((k) => {
    const pool = CH.filter((c) => c.rank === k);
    const own = ownedCount(pool);
    const name = RANK_TITLE[k] || k;
    const steps = [
      [`첫 ${k}`, `${k} 1장 획득`, 1],
      [`${name} 수집가`, `${k} 25% 모으기`, Math.ceil(pool.length * 0.25)],
      [`${name} 마스터`, `${k} 절반 모으기`, Math.ceil(pool.length / 2)],
      [`${k} 컴플리트`, `${k} 전부 모으기`, pool.length],
    ];
    const seen = new Set();
    const items = steps
      .filter(([, , g]) => g > 0 && !seen.has(g) && seen.add(g))
      .map(([t, d, g]) => goalAch(t, d, own, g));
    return { title: k, color: RANK_UI[k] || '#555', foil: (FOIL[k] || FOIL.N).foil, own, total: pool.length, items };
  });

  return { base, genre, rank };
}

function achRow(a) {
  const bar = a.goal > 1 ? `<i class="ach-bar"><i style="width:${pctOf(a.have, a.goal)}%"></i></i><em>${fmt(a.have)} / ${fmt(a.goal)}</em>` : '';
  return `
    <article class="ach${a.done ? ' is-done' : ''}">
      <div><b>${escapeText(a.title)}</b><small>${escapeText(a.desc)}</small>${bar}</div>
      <span class="${a.done ? 'done' : ''}">${a.done ? '달성' : '미달성'}</span>
    </article>`;
}

let achTab = 'base';

function paintAch() {
  const g = achGroups();
  const list = [...g.base, ...g.genre.flatMap((x) => x.items), ...g.rank.flatMap((x) => x.items)];
  const count = (items) => `${items.filter((a) => a.done).length}/${items.length}`;
  const tabs = [
    ['base', '기본', g.base],
    ['genre', '장르별', g.genre.flatMap((x) => x.items)],
    ['rank', '랭크별', g.rank.flatMap((x) => x.items)],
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
    ${achTab === 'base' ? g.base.map(achRow).join('') : g[achTab].map(section).join('')}`;
}

function openPtSheet() {
  $('pt-sheet-pt').textContent = S.pt.toLocaleString('ko-KR');
  const opts = [
    { label: '10연 해금', cost: 150, done: S.ten, run: () => { S.pt -= 150; S.ten = true; save(); } },
    ...PACKS.filter((p) => p.cost).map((p) => ({
      label: `「${p.name}」팩 해금`,
      cost: p.cost,
      done: S.packs.includes(p.key),
      run: () => unlockPack(p.key),
    })),
    { label: 'SR 이상 확정 1회', cost: 180, done: false, run: () => pullGuaranteed('SR', 180) },
    { label: 'SSR 이상 확정 1회', cost: 900, done: false, run: () => pullGuaranteed('SSR', 900) },
  ];
  $('pt-options').innerHTML = opts
    .map(
      (o, i) => `
      <button type="button" data-opt="${i}" ${o.done || S.pt < o.cost ? 'disabled' : ''}
        style="min-height:48px;border-radius:12px;background:#f2f2f2;font-weight:700;text-align:left;padding:0 14px;display:flex;justify-content:space-between;width:100%">
        <span>${o.label}${o.done ? ' ✓' : ''}</span><span>${o.cost}pt</span>
      </button>`,
    )
    .join('');
  $('pt-options').onclick = (e) => {
    const btn = e.target.closest('button[data-opt]');
    if (!btn || btn.disabled) return;
    const opt = opts[Number(btn.dataset.opt)];
    if (!opt || opt.done || S.pt < opt.cost) return;
    $('pt-sheet').close();
    opt.run();
  };
  $('pt-sheet').showModal();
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
$('pull-pt').onclick = () => openPtSheet();
$('pt-btn').onclick = () => openPtSheet();
$('ov-close').onclick = () => closeOverlay();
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
document.addEventListener(
  'click',
  (e) => {
    const btn = e.target.closest?.('button');
    if (btn && !btn.disabled && btn.dataset.act !== 'fav') sfx.play('tap', { gain: 0.8 });
  },
  true,
);
$('nav-gacha').onclick = () => setView('gacha');
$('nav-zukan').onclick = () => setView('zukan');
$('nav-ach').onclick = () => setView('ach');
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
  for (const b of $('z-mode').querySelectorAll('[data-zmode]')) {
    b.setAttribute('aria-pressed', String(b === btn));
  }
  paintZukan();
};
$('z-pack').onclick = (e) => {
  const btn = e.target.closest('[data-zpack]');
  if (!btn) return;
  zPack = btn.dataset.zpack;
  paintZukan();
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
  const btn = e.target.closest('[data-id]');
  if (!btn) return;
  const ch = byId[btn.dataset.id];
  if (ch && S.owned[ch.id]) showDetail(ch);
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

new IntersectionObserver(([e]) => $('pack').classList.toggle('is-off', !e.isIntersecting), { threshold: 0.01 }).observe($('pack'));

paintPacks();
paintOdds();
paintChrome();
setView('gacha');

fetch(`${import.meta.env.BASE_URL}data/channels.json`)
  .then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  })
  .then((data) => {
    useData(data);
    setView(view);
    paintChrome();
    paintFinder();
    sfx.prefetch();
  })
  .catch((err) => {
    console.error('[data]', err);
    $('pack-info').textContent = '채널 정보를 불러오지 못했습니다. 새로고침해 주세요.';
  });
