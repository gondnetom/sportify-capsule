import { JUICE, RANK_ORDER, RANK_COLOR, rankIdx, reduced, shake, flash, vibrate } from './fx.js';
import { FOIL } from './core.js';
import { packMarkup } from './pack.js';
import { bindHolo } from './holo.js';
import { play, playReveal, stopAll } from './sfx.js';

const SEAL = 0.15;
const CARD_ZOOM = 1.5;
const RAINBOW = 'conic-gradient(#ff7ab8,#ffe27a,#8ff0c2,#8fc6ff,#c9a2ff,#ff7ab8)';
const AURA = { SR: RANK_COLOR.SR, SSR: RANK_COLOR.SSR, UR: RANK_COLOR.UR, LR: RAINBOW };
const scaleMs = (ms) => (reduced ? ms * 0.35 : ms);
const sparkColor = (k) => (k === 'N' ? '#ffffff' : RANK_COLOR[k]);

/**
 * 팩 제시 → 밀어서 뜯기(탭/Enter도 가능) → 충전(빛이 레어도 색으로 승급) → 뜯김 → 카드가 팩에서 나옴
 * → 뒤집기와 레어도별 임팩트. 여러 장이면 한 장씩 넘긴 뒤 요약 그리드.
 */
export function runOpening({ overlay, body, fxLayer, fx, pack, results, cardHtml, onFinish }) {
  let skipping = false;
  let aborted = false;
  let focused = false;
  let tapHook = null;
  let sweepNow = null;
  const pending = new Set();

  const live = () => !skipping && !aborted;
  const sound = (name, opt) => live() && play(name, opt);
  const wait = (ms) =>
    new Promise((resolve) => {
      if (!live() || ms <= 0) return resolve();
      const done = () => {
        clearTimeout(t);
        pending.delete(done);
        resolve();
      };
      const t = setTimeout(done, scaleMs(ms));
      pending.add(done);
    });
  const waitTap = (timeout = 0) =>
    new Promise((resolve) => {
      if (!live()) return resolve();
      let t = 0;
      const done = () => {
        clearTimeout(t);
        pending.delete(done);
        if (tapHook === done) tapHook = null;
        resolve();
      };
      tapHook = done;
      pending.add(done);
      if (timeout) t = setTimeout(done, timeout);
    });
  const running = new Set();
  const anim = (el, kf, opt) => {
    if (aborted) return Promise.resolve();
    const a = el.animate(kf, { ...opt, duration: scaleMs(opt.duration) });
    if (skipping) a.finish();
    running.add(a);
    return a.finished.catch(() => {}).finally(() => running.delete(a));
  };

  const best = results.reduce((b, r) => (rankIdx(r.card.rank) > rankIdx(b) ? r.card.rank : b), 'N');
  const J = JUICE[best];
  const multi = results.length > 1;

  const slot = (r, i) => {
    const k = r.card.rank;
    return `
      <div class="op-card" style="--i:${i};z-index:${results.length - i};--ac:${AURA[k] || 'transparent'}">
        <div class="side back">
          <div class="aura"></div>
          <div class="cback"><i class="mk"><span>★</span></i><b>YOUTUBER GACHA</b></div>
        </div>
        <div class="side front">${cardHtml(r)}</div>
      </div>`;
  };

  body.innerHTML = `
    <div class="op-scene">
      <p class="op-count" hidden></p>
      <div class="pk-wrap enter">
        <div class="op-cards">${results.map(slot).join('')}</div>
        ${packMarkup(pack, { hint: '◀ 밀어서 뜯기 ▶' })}
      </div>
      <p class="op-hint">팩 윗부분을 옆으로 밀어서 뜯어 주세요 · 탭해도 열려요</p>
    </div>
    <div class="op-actions"></div>`;

  const scene = body.querySelector('.op-scene');
  const pk = body.querySelector('.pk');
  const cardsEl = body.querySelector('.op-cards');
  const hint = body.querySelector('.op-hint');
  const count = body.querySelector('.op-count');
  pk.classList.add('idle', 'live');
  bindHolo(pk);

  const setLevel = (k) => {
    if (aborted) return;
    const lv = String(rankIdx(k));
    fxLayer.style.setProperty('--lc', RANK_COLOR[k]);
    fxLayer.style.setProperty('--lv', lv);
    pk.style.setProperty('--lc', RANK_COLOR[k]);
    pk.style.setProperty('--lv', lv);
    fxLayer.className = `op-fx c-${k}${focused ? ' focus' : ''}`;
  };
  const focus = (on) => {
    if (aborted) return;
    focused = on;
    fxLayer.classList.toggle('focus', on);
  };
  const sayHint = (text) => {
    hint.textContent = text;
    hint.hidden = !text;
  };
  const seam = () => {
    const r = pk.getBoundingClientRect();
    return { r, y: r.top + r.height * SEAL };
  };

  function ring(x, y, k) {
    if (!live()) return;
    const d = document.createElement('i');
    d.className = 'op-ring';
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    d.style.setProperty('--c', k === 'LR' ? '#ffffff' : RANK_COLOR[k]);
    overlay.appendChild(d);
    d.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 },
        { transform: 'translate(-50%,-50%) scale(7)', opacity: 0 },
      ],
      { duration: scaleMs(560), easing: 'cubic-bezier(.2,.8,.3,1)' },
    ).finished.then(
      () => d.remove(),
      () => d.remove(),
    );
  }

  function rankText(k) {
    const d = document.createElement('div');
    d.className = 'op-rk';
    d.textContent = k;
    d.style.setProperty('--foil', (FOIL[k] || FOIL.N).foil);
    d.style.setProperty('--g', RANK_COLOR[k]);
    overlay.appendChild(d);
    return d;
  }

  let cutting = true;
  let cutEndedAt = 0;
  const tap = (onPack) => {
    if (tapHook) tapHook();
    else if (cutting) {
      if (!onPack) sweepNow?.();
    } else if (performance.now() - cutEndedAt > 300) {
      api.skip();
    }
  };
  const onClick = (e) => {
    if (e.target.closest('.op-actions')) return;
    tap(!!e.target.closest('.pk'));
  };
  const onKey = (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (e.target.closest?.('.op-actions, .overlay-top')) return;
    e.preventDefault();
    tap(false);
  };
  body.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);

  function cut() {
    return new Promise((resolve) => {
      if (!live()) return resolve(1);
      const line = pk.querySelector('.pk-cut i');
      let start = null;
      let dragged = false;
      let sweeping = false;
      let done = false;
      const draw = (a, b) => {
        line.style.left = `${Math.min(a, b) * 100}%`;
        line.style.width = `${Math.abs(b - a) * 100}%`;
      };
      const end = (dir) => {
        if (done) return;
        done = true;
        sweepNow = null;
        pk.removeEventListener('pointerdown', down);
        pk.removeEventListener('pointermove', move);
        pk.removeEventListener('pointerup', up);
        pk.removeEventListener('pointercancel', up);
        pending.delete(onSkip);
        sound('cut');
        resolve(dir);
      };
      const sweep = (dir) => {
        if (done || sweeping) return;
        sweeping = true;
        line.style.transition = '';
        const t0 = performance.now();
        const dur = scaleMs(280);
        const step = (now) => {
          if (done) return;
          const k = Math.min(1, (now - t0) / dur);
          const b = dir > 0 ? k : 1 - k;
          draw(dir > 0 ? 0 : 1, b);
          const { r, y } = seam();
          fx.sparks(r.left + r.width * b, y, { n: 3, speed: 300, life: 0.4, size: 1.8 });
          if (k < 1) requestAnimationFrame(step);
          else end(dir);
        };
        requestAnimationFrame(step);
      };
      const down = (e) => {
        if (done || sweeping) return;
        pk.setPointerCapture?.(e.pointerId);
        const r = pk.getBoundingClientRect();
        start = { x: e.clientX, p: (e.clientX - r.left) / r.width };
        dragged = false;
        line.style.transition = '';
      };
      const move = (e) => {
        if (!start || done || sweeping) return;
        const dx = e.clientX - start.x;
        if (!dragged && Math.abs(dx) < 8) return;
        dragged = true;
        const { r, y } = seam();
        const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        draw(start.p, p);
        fx.sparks(e.clientX, y, { n: 3, speed: 280, life: 0.4, size: 1.8 });
        if (Math.abs(dx) >= r.width * 0.6) {
          draw(0, 1);
          end(dx > 0 ? 1 : -1);
        }
      };
      const up = () => {
        if (!start || done) return;
        const wasDrag = dragged;
        start = null;
        if (!wasDrag) {
          sweep(1);
          return;
        }
        line.style.transition = 'width .2s ease, left .2s ease';
        draw(0.5, 0.5);
      };
      const onSkip = () => end(1);
      pending.add(onSkip);
      sweepNow = () => sweep(1);
      pk.addEventListener('pointerdown', down);
      pk.addEventListener('pointermove', move);
      pk.addEventListener('pointerup', up);
      pk.addEventListener('pointercancel', up);
    });
  }

  async function reveal(el, r, solo) {
    const k = r.card.rank;
    const lv = rankIdx(k);
    const Jc = JUICE[k];

    if (lv >= 2) {
      el.classList.add('glow');
      sound('reveal_sr', { gain: 2 + lv * 0.3 });
      sayHint('탭해서 공개');
      await waitTap(solo ? 1800 : 0);
      sayHint('');
    } else {
      await wait(solo ? 160 : 120);
    }

    if (Jc.focus) focus(true);
    let rk = null;
    if (Jc.text && live()) {
      rk = rankText(k);
      await wait(Jc.text);
    }

    el.classList.add('flipped');
    sound('flip');
    await wait(180);
    if (rk) {
      rk.classList.add('out');
      setTimeout(() => rk.remove(), 220);
    }
    el.classList.remove('glow');
    setLevel(k);

    if (live()) {
      playReveal(k);
      if (Jc.flash) flash(overlay, true);
      else if (lv >= 1) flash(overlay, false);
      shake(body, Jc.shake);
      vibrate(Jc.vib);
      const rr = el.getBoundingClientRect();
      const cx = rr.left + rr.width / 2;
      const cy = rr.top + rr.height / 2;
      fx.sparks(cx, cy, {
        n: 10 + lv * 14,
        color: sparkColor(k),
        rainbow: k === 'LR',
        speed: 320 + lv * 110,
        life: 0.75,
        size: 2.2,
        gravity: 500,
      });
      if (Jc.confetti) fx.confetti(Jc.confetti, { x: cx, y: rr.top + rr.height * 0.3 });
      if (lv >= 2) ring(cx, cy, k);
      const hold = Jc.stop / (Jc.stop + 320);
      cardsEl.animate([{ scale: 1.1 }, { scale: 1.1, offset: hold }, { scale: 1 }], {
        duration: Jc.stop + 320,
        easing: 'cubic-bezier(.2,1.4,.4,1)',
      });
    }
    await wait(Jc.stop + 240);
    focus(false);
    const holo = el.querySelector('.holo-card');
    if (holo) bindHolo(holo);
  }

  function showSummary() {
    if (aborted) return;
    scene.innerHTML = `<div class="op-grid">${results
      .map((r, i) => `<div class="cell" style="--i:${i}">${cardHtml(r)}</div>`)
      .join('')}</div>`;
    scene.querySelectorAll('.holo-card').forEach(bindHolo);
    setLevel(best);
    sound('summary', { gain: 0.8 });
  }

  function cleanup() {
    body.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    tapHook = null;
    sweepNow = null;
  }

  function finish() {
    if (aborted) return;
    cleanup();
    if (hint.isConnected) sayHint('');
    onFinish?.({ best });
  }

  (async () => {
    setLevel('N');
    sound('pack_in');
    await wait(420);
    if (aborted) return;

    const dir = await cut();
    cutting = false;
    cutEndedAt = performance.now();
    sayHint(live() ? '탭하면 바로 결과 보기' : '');
    pk.classList.remove('idle');

    // 충전: 빛이 낮은 레어도 색에서 실제 레어도까지 한 단계씩 올라간다
    const top = rankIdx(best);
    const steps = RANK_ORDER.slice(Math.max(0, top - J.promo), top + 1);
    const per = (J.dur * 1000) / steps.length;
    pk.classList.add('charging');
    for (let s = 0; s < steps.length; s++) {
      const k = steps[s];
      const lv = rankIdx(k);
      if (J.focus && lv >= 3) focus(true);
      setLevel(k);
      pk.style.setProperty('--amp', String(1 + lv * 1.5 + s * 0.8));
      if (live()) {
        const { r, y } = seam();
        ring(r.left + r.width / 2, y, k);
        fx.sparks(r.left + r.width / 2, y, {
          n: 8 + lv * 4,
          color: sparkColor(k),
          rainbow: k === 'LR',
          speed: 260 + lv * 60,
          spread: Math.PI,
          life: 0.5,
        });
        vibrate([8 + lv * 5]);
        play('charge', { rate: 2 ** ((s * 3 - 4) / 12), gain: 0.7 + s * 0.08 });
      }
      await wait(per);
    }
    if (J.peak) {
      pk.classList.add('peak');
      sound('peak');
      await wait(J.peak);
    }

    // 뜯김
    pk.classList.remove('charging', 'peak');
    pk.style.setProperty('--dir', String(dir));
    pk.classList.add('still', 'torn');
    if (live()) {
      const { r, y } = seam();
      for (let i = 0; i <= 6; i++) {
        fx.sparks(r.left + (r.width * i) / 6, y, {
          n: 5 + top,
          color: sparkColor(best),
          rainbow: best === 'LR',
          speed: 420 + top * 60,
          spread: Math.PI * 0.9,
          life: 0.6,
        });
      }
      flash(overlay, false);
      shake(body, [2, 5, 200]);
      vibrate([22]);
      play('tear');
    }
    await wait(240);
    sound('slide');

    // 카드가 팩에서 올라오고, 팩은 아래로 떨어진다
    await anim(
      cardsEl,
      [{ transform: 'translate(-50%,-50%) scale(.86)' }, { transform: 'translate(-50%,-88%) scale(.86)' }],
      { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' },
    );
    cardsEl.style.zIndex = '3';
    pk.classList.add('fall');
    sayHint('');
    const big = Math.min(
      CARD_ZOOM,
      ((scene.clientHeight - 64) * 0.96) / cardsEl.offsetHeight,
      (scene.clientWidth * 0.96) / cardsEl.offsetWidth,
    );
    await anim(
      cardsEl,
      [{ transform: 'translate(-50%,-88%) scale(.86)' }, { transform: `translate(-50%,-50%) scale(${Math.max(1, big)})` }],
      { duration: 460, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' },
    );

    const els = [...cardsEl.querySelectorAll('.op-card')];
    if (!multi) {
      await reveal(els[0], results[0], true);
    } else {
      count.hidden = false;
      for (let i = 0; i < els.length; i++) {
        if (aborted) return;
        count.textContent = `${i + 1} / ${els.length}`;
        await reveal(els[i], results[i], false);
        if (i < els.length - 1) {
          sayHint('탭해서 다음 카드');
          await waitTap();
          sayHint('');
          sound('next');
          anim(
            els[i],
            [
              { translate: '0 0', rotate: '0deg' },
              { translate: '-120vw 8vh', rotate: '-20deg' },
            ],
            { duration: 360, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' },
          );
          await wait(110);
        }
      }
      sayHint('탭해서 결과 보기');
      await waitTap();
      showSummary();
    }
    finish();
  })().catch((err) => console.error('[opening]', err));

  const api = {
    skip() {
      if (skipping || aborted) return;
      skipping = true;
      stopAll();
      play('flip');
      playReveal(best);
      fx.clear();
      overlay.querySelectorAll('.op-rk').forEach((n) => n.remove());
      focus(false);
      for (const a of [...running]) a.finish();
      for (const fn of [...pending]) fn();
    },
    abort() {
      aborted = true;
      skipping = true;
      stopAll();
      cleanup();
      for (const fn of [...pending]) fn();
      fx.clear();
      overlay.querySelectorAll('.op-rk, .op-ring, .op-flash').forEach((n) => n.remove());
    },
  };
  return api;
}
