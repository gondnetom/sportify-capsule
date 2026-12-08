import { primeCover, cachedArt } from './cover.js';
const REST_EX = 4;

/** 카드 밖 커서의 기울기: 카드 가장자리에서 이 비율만큼 기울고, 화면 끝에서 최대가 된다 */
const EDGE_TILT = 0.6;

/** 커서 위치를 카드 기준 -1..1 로. 카드 안은 EDGE_TILT 까지, 카드 밖은 화면 끝까지 나머지를 쓴다 */
function reach(p, lo, hi, max) {
  const c = (lo + hi) / 2;
  const half = (hi - lo) / 2;
  const d = p - c;
  const a = Math.abs(d);
  if (a <= half) return (d / half) * EDGE_TILT;
  const room = Math.max(1, (d < 0 ? c : max - c) - half);
  return Math.sign(d) * Math.min(1, EDGE_TILT + ((1 - EDGE_TILT) * (a - half)) / room);
}

/**
 * follow: 크게 보는 한 장. 마우스가 카드 밖 어디에 있어도 커서를 따라 기운다.
 * (forEach(bindHolo) 로도 불리므로 두 번째 인자가 객체일 때만 옵션으로 본다)
 */
export function bindHolo(el, opts) {
  if (!el || el.dataset.holoBound) return;
  el.dataset.holoBound = '1';
  primeCover(el);
  fitTitle(el);
  const follow = typeof opts === 'object' && opts?.follow;

  let frame = 0;
  let next = null;
  const flush = () => {
    frame = 0;
    if (next) apply(...next);
  };
  const set = (x, y, active) => {
    next = [x, y, active];
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const apply = (x, y, active) => {
    const r = el.getBoundingClientRect();
    let px;
    let py;
    if (follow) {
      px = 0.5 + reach(x, r.left, r.right, innerWidth) / 2;
      py = 0.5 + reach(y, r.top, r.bottom, innerHeight) / 2;
    } else {
      px = Math.min(1, Math.max(0, (x - r.left) / r.width));
      py = Math.min(1, Math.max(0, (y - r.top) / r.height));
    }
    const rx = active ? (0.5 - py) * 34 : 0;
    const ry = active ? (px - 0.5) * 42 : 0;
    const hyp = Math.sqrt((px - 0.5) ** 2 + (py - 0.5) ** 2);
    el.style.setProperty('--mx', `${(px * 100).toFixed(2)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(2)}%`);
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--hyp', hyp.toFixed(3));
    // 아크릴 두께: 기울어진 반대쪽 옆면이 보인다
    const rad = Math.PI / 180;
    el.style.setProperty('--ex', `${(REST_EX - Math.sin(ry * rad) * 26).toFixed(2)}px`);
    el.style.setProperty('--ey', `${(5 + Math.sin(rx * rad) * 22).toFixed(2)}px`);
    el.style.setProperty('--o', active ? Math.min(1, hyp * 1.6 + 0.2).toFixed(3) : '0');
  };

  const onMove = (e) => {
    const p = e.touches ? e.touches[0] : e;
    set(p.clientX, p.clientY, true);
  };
  const onLeave = () => set(0, 0, false);

  if (follow) {
    const onWinMove = (e) => {
      if (!el.isConnected) return unbind();
      if (e.pointerType === 'mouse') set(e.clientX, e.clientY, true);
    };
    const onWinOut = (e) => {
      if (!e.relatedTarget) onLeave();
    };
    const unbind = () => {
      removeEventListener('pointermove', onWinMove);
      document.removeEventListener('pointerout', onWinOut);
    };
    addEventListener('pointermove', onWinMove, { passive: true });
    document.addEventListener('pointerout', onWinOut);
  }

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerenter', onMove);
  el.addEventListener('pointerleave', (e) => {
    if (!(follow && e.pointerType === 'mouse')) onLeave();
  });
  el.addEventListener('touchmove', onMove, { passive: true });
  el.addEventListener('touchend', onLeave);
}

export function cardMarkup(ch, { isNew = false, foil } = {}) {
  const f = foil || { foil: '#ddd', glow: '#0003' };
  const descArtist = ch.artist || '미상';
  return `
    <div class="holo-card rank-${ch.rank}" style="--foil:${f.foil};--g:${f.glow}">
      <i class="kr-tab" aria-hidden="true"><i class="kr-edge"></i><i class="kr-plate"></i><i class="kr-hole"></i></i>
      <i class="acr" aria-hidden="true"></i>
      <div class="shell">
        <div class="face">
          <div class="head">
            <h2>${escapeHtml(ch.name)}</h2>
            <span class="rank-tag">${ch.rank}</span>
          </div>
          <div class="art">
            <img alt="" data-id="${escapeHtml(ch.id)}" data-title="${escapeHtml(ch.name)}" data-artist="${escapeHtml(ch.artist || '')}" data-caa="${escapeHtml(ch.cover ? ch._icon : '')}" data-fb="${escapeHtml(ch._fb || '')}"${cachedArt(ch.id) ? ` src="${escapeHtml(cachedArt(ch.id))}"` : ''} decoding="async" referrerpolicy="no-referrer" />
            ${isNew ? '<span class="new">NEW</span>' : ''}
          </div>
          <p class="desc"><small>아티스트</small><span>${escapeHtml(descArtist)}</span></p>
          <p class="listen"><span>청취지수 ${escapeHtml(ch._listenText || '0')}</span><em>${escapeHtml(ch._packName)}</em></p>
          <div class="glare"></div>
          <div class="shine"></div>
          <div class="spark"></div>
        </div>
      </div>
    </div>
  `;
}

export function fitTitle(card) {
  const h2 = card.querySelector?.('.head h2');
  if (!h2) return;
  const run = () => {
    if (!h2.clientWidth) return;
    h2.style.fontSize = '';
    h2.classList.remove('is-two', 'is-measuring');
    if (h2.scrollWidth <= h2.clientWidth + 1) return;
    h2.classList.add('is-two', 'is-measuring');
    const head = h2.closest('.head');
    const limit = Math.max(0, (head?.clientHeight || 0) - 2);
    let size = 6;
    const min = 4.2;
    while (size > min) {
      h2.style.fontSize = `${size}cqw`;
      if (h2.scrollHeight <= limit) break;
      size = Math.round((size - 0.25) * 100) / 100;
    }
    h2.style.fontSize = `${Math.max(size, min)}cqw`;
    h2.classList.remove('is-measuring');
  };
  run();
  if (!h2.clientWidth) requestAnimationFrame(run);
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
