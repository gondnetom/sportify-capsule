/** 가만히 있을 때도 살짝 옆에서 보는 시점이라 아크릴 옆면이 보인다 (holo.css --ex 기본값과 같게) */
const REST_EX = 4;

export function bindHolo(el) {
  if (!el || el.dataset.holoBound) return;
  el.dataset.holoBound = '1';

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
    const px = Math.min(1, Math.max(0, (x - r.left) / r.width));
    const py = Math.min(1, Math.max(0, (y - r.top) / r.height));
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

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerenter', onMove);
  el.addEventListener('pointerleave', onLeave);
  el.addEventListener('touchmove', onMove, { passive: true });
  el.addEventListener('touchend', onLeave);
}

export function cardMarkup(ch, { isNew = false, foil } = {}) {
  const f = foil || { foil: '#ddd', glow: '#0003' };
  const [, num = ch._subsText, unit = ''] = /^([\d.,]+)(.*)$/.exec(ch._subsText) || [];
  const desc = ch.desc?.trim() || `${ch._packName} 채널`;
  return `
    <div class="holo-card rank-${ch.rank}" style="--foil:${f.foil};--g:${f.glow}">
      <i class="kr-tab" aria-hidden="true"><i class="kr-edge"></i><i class="kr-plate"></i><i class="kr-hole"></i></i>
      <i class="acr" aria-hidden="true"></i>
      <div class="shell">
        <div class="face">
          <header class="head">
            <h2>${escapeHtml(ch.name)}</h2>
            <span class="rank-tag">${ch.rank}</span>
          </header>
          <div class="art">
            <img alt="" src="${ch._icon}" loading="lazy" referrerpolicy="no-referrer" />
            ${isNew ? '<span class="new">NEW</span>' : ''}
          </div>
          <p class="desc">${escapeHtml(desc)}</p>
          <div class="subs">
            <small>구독자</small>
            <strong><b>${num}</b>${unit ? `<i>${unit}</i>` : ''}</strong>
            <em>${ch.no ? `국내 #${ch.no.toLocaleString('ko-KR')} · ` : ''}${escapeHtml(ch._packName)}</em>
          </div>
          <div class="glare"></div>
          <div class="shine"></div>
          <div class="spark"></div>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
