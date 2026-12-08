import { RANK_COLOR, rankIdx, flash, shake, vibrate } from './fx.js';
import { readyCover } from './cover.js';
import { bindHolo } from './holo.js';
import { CAP_R, ease } from './machine3d.js';
import { capPop, impact, play, playReveal, riser, stopAll } from './sfx.js';

const EASE_OUT = 'cubic-bezier(.23, 1, .32, 1)';
const EASE_IN_OUT = 'cubic-bezier(.645, .045, .355, 1)';
/** 화면 위아래로 이만큼 바깥까지만 키링을 그려 두고, 더 멀어지면 비운다 */
const KEEP_MARGIN = '400px 0px';
/** 쏟아진 캡슐이 내려앉는 카메라 앞 거리 */
const NEAR = 1.25;

/**
 * 50연속·500연속. 동전이 쏟아져 들어가고 손잡이가 불똥 튀게 돌아간 뒤,
 * 게이트에서 3D 캡슐이 쏟아지다 앞에서부터 팡팡 갈라지고, 키링이 랭크순 5열 격자로 자리 잡는다.
 * 격자는 전부 스크롤할 수 있지만 키링은 화면 근처 칸에만 그린다.
 * 500연속은 캡슐이 더 잘고 많고, 숫자가 더 크다.
 */
export function runBulk({ overlay, body, fxLayer, fx, m3d, stage, results, cardHtml, count, again = false, onFinish }) {
  let skipping = false;
  let aborted = false;
  let hurry = false;
  const pending = new Set();
  const running = new Set();
  const live = () => !skipping && !aborted;
  const D = (ms) => (hurry ? ms * 0.4 : ms);
  const tier = count >= 500 ? 'xl' : 'lg';

  const parade = results
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rankIdx(b.r.card.rank) - rankIdx(a.r.card.rank) || (b.r.card.listens || 0) - (a.r.card.listens || 0));
  const best = parade[0]?.r.card.rank || 'N';

  body.innerHTML = `
    <div class="op-scene bulk-scene" data-tier="${tier}">
      <div class="bulk-grid is-wait">${parade
        .map(({ i }) => `<div class="bulk-cell" data-i="${i}"><div class="cell-inner"></div></div>`)
        .join('')}</div>
      <p class="bulk-count" hidden><b>0</b><small>${count}연속</small></p>
    </div>
    <div class="op-actions"></div>`;
  const scene = body.querySelector('.op-scene');
  const grid = scene.querySelector('.bulk-grid');
  const countEl = scene.querySelector('.bulk-count');
  const countNum = countEl.querySelector('b');
  const cells = [...grid.children];

  const fill = async (cell) => {
    const inner = cell.firstElementChild;
    if (inner.firstElementChild) return;
    const card = results[Number(cell.dataset.i)]?.card;
    if (card) await readyCover(card);
    if (!cell.isConnected || inner.firstElementChild) return;
    inner.innerHTML = cardHtml(results[Number(cell.dataset.i)]);
    bindHolo(inner.querySelector('.holo-card'));
  };
  const io = new IntersectionObserver(
    (entries) => {
      if (!grid.isConnected) return io.disconnect();
      for (const e of entries) {
        if (e.isIntersecting) fill(e.target);
        else e.target.firstElementChild.replaceChildren();
      }
    },
    { root: grid, rootMargin: KEEP_MARGIN },
  );

  const setLevel = (k) => {
    if (aborted) return;
    fxLayer.style.setProperty('--lc', RANK_COLOR[k]);
    fxLayer.style.setProperty('--lv', String(rankIdx(k)));
    fxLayer.className = `op-fx c-${k}`;
  };

  const wait = (ms) =>
    new Promise((resolve) => {
      if (!live() || ms <= 0) return resolve();
      const done = () => {
        clearTimeout(t);
        pending.delete(done);
        resolve();
      };
      const t = setTimeout(done, ms);
      pending.add(done);
    });

  const anim = (el, kf, opt) => {
    if (aborted || !el) return Promise.resolve();
    const a = el.animate(kf, opt);
    if (skipping) a.finish();
    else if (hurry) a.playbackRate = 2.6;
    running.add(a);
    return a.finished.catch(() => {}).finally(() => running.delete(a));
  };

  const onClick = (e) => {
    if (e.target.closest('button, a')) return;
    if (!live()) return;
    if (!hurry) {
      hurry = true;
      m3d?.finishAll();
      for (const a of running) a.playbackRate = 2.6;
      for (const fn of [...pending]) fn();
    } else if (m3d?.coins.size) m3d.finishAll();
  };
  overlay.addEventListener('click', onClick);

  // 첫 화면에 보이는 칸만 캡슐에서 날아온다
  let front = [];
  let capN = 0;
  function layout() {
    const h = grid.clientHeight;
    front = cells.filter((c) => c.offsetTop < h);
    front.forEach(fill);
    capN = m3d ? Math.max(front.length, Math.min(results.length, tier === 'xl' ? 100 : 30)) : 0;
    cells.forEach((c) => io.observe(c));
  }

  function capRank(i) {
    if (i < front.length) return results[Number(front[i].dataset.i)].card.rank;
    const rest = parade.length - front.length;
    return (rest > 0 ? parade[front.length + ((i - front.length) % rest)] : parade[i % parade.length]).r.card.rank;
  }

  /**
   * 캡슐이 내려앉을 자리: 화면 안 영역에 서로 닿지 않는 벌집 격자로, 모두 같은 거리(NEAR)에 둔다.
   * 0번이 왼쪽 위, 격자 순서대로 열리면서 키링이 같은 순서의 칸으로 날아간다.
   */
  let spots = [];
  let spotScale = 0.6;
  function planSpots() {
    const cam = m3d.camera;
    cam.updateMatrixWorld();
    const W = m3d.canvas.clientWidth;
    const H = m3d.canvas.clientHeight;
    const box = { x: W * 0.05, y: H * 0.17, w: W * 0.9, h: H * 0.66 };
    let best = { cell: 0, cols: 1, rows: capN };
    for (let cols = 1; cols <= capN; cols++) {
      const rows = Math.ceil(capN / cols);
      const cell = Math.min(box.w / (cols + (rows > 1 ? 0.5 : 0)), box.h / (1 + (rows - 1) * 0.866));
      if (cell > best.cell) best = { cell, cols, rows };
    }
    const { cell, cols, rows } = best;
    const usedW = cell * (cols + (rows > 1 ? 0.5 : 0));
    const usedH = cell * (1 + (rows - 1) * 0.866);
    const x0 = box.x + (box.w - usedW) / 2 + cell / 2;
    const y0 = box.y + (box.h - usedH) / 2 + cell / 2;
    const hH = Math.tan((cam.fov * Math.PI) / 360) * NEAR;
    const hW = hH * cam.aspect;
    const rPx = Math.min(cell * 0.42, H * (tier === 'xl' ? 0.034 : 0.055));
    spotScale = (rPx * 2 * hH) / (H * CAP_R);
    spots = Array.from({ length: capN }, (_, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const px = x0 + (col + (row % 2) * 0.5) * cell;
      const py = y0 + row * 0.866 * cell;
      return cam.localToWorld(cam.position.clone().set(((px / W) * 2 - 1) * hW, (1 - (py / H) * 2) * hH, -NEAR));
    });
  }

  /** 게이트에서 나오는 순서: 이웃 자리로 연달아 날아가지 않도록 건너뛰며 섞는다 */
  function pourOrder(n) {
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    let step = Math.max(1, Math.round(n * 0.382));
    while (n > 1 && gcd(step, n) !== 1) step++;
    return Array.from({ length: n }, (_, j) => (j * step) % n);
  }

  const caps = [];
  function pourOne(i) {
    const c = m3d.spawn(capRank(i));
    c.scale.setScalar(0.6);
    caps[i] = c;
    const dur = D(T.capDur);
    const s1 = spotScale;
    return Promise.all([
      m3d.moveTo(c, spots[i], dur, ease.out, 4),
      m3d.tween(dur, (k) => c.scale.setScalar(0.6 + (s1 - 0.6) * k), ease.out),
    ]);
  }

  function flyCard(i, from) {
    const inner = front[i].firstElementChild;
    const sr = scene.getBoundingClientRect();
    const cr = inner.getBoundingClientRect();
    const fx0 = from ? from.x : sr.left + sr.width / 2;
    const fy0 = from ? from.y : sr.top + sr.height * 0.6;
    const dx = fx0 - (cr.left + cr.width / 2);
    const dy = fy0 - (cr.top + cr.height / 2);
    return anim(
      inner,
      [
        { transform: `translate(${dx}px, ${dy}px) scale(.16) rotate(-12deg)`, opacity: 0, easing: EASE_OUT },
        { transform: `translate(${dx}px, ${dy}px) scale(.62) rotate(4deg)`, opacity: 1, offset: 0.32, easing: EASE_IN_OUT },
        { transform: 'none', opacity: 1 },
      ],
      { duration: D(tier === 'xl' ? 980 : 860), fill: 'backwards' },
    ).then(() => {
      inner.style.opacity = '1';
    });
  }

  function showFinal() {
    countEl.hidden = true;
    for (const a of [...running]) a.finish();
    m3d?.removeLive();
    m3d?.setGlobeRanks(null);
    grid.classList.remove('is-wait');
    scene.classList.add('is-settled');
    setLevel(best);
    stage?.classList.add('dim');
  }

  function cleanup() {
    overlay.removeEventListener('click', onClick);
    for (const fn of [...pending]) fn();
  }

  let finished = false;
  function finish() {
    if (finished || aborted) return;
    finished = true;
    showFinal();
    cleanup();
    if (m3d) m3d.skipping = false;
    onFinish?.();
  }

  const sound = (name, opt) => live() && play(name, opt);
  const T =
    tier === 'xl'
      ? { coins: 40, coinDur: 300, coinGap: 46, charge: 1400, turns: 14, spin: 3400, fly: 260, pour: 1600, capDur: 360 }
      : { coins: 20, coinDur: 360, coinGap: 58, charge: 950, turns: 7, spin: 2200, fly: 320, pour: 850, capDur: 420 };
  const xl = tier === 'xl';
  /** 동전 폭풍(한번 더 일 때는 생략) → 손잡이 클로즈업, 점점 빨라지다 불똥이 튀고 → 마지막에 펑 */
  async function intro() {
    if (!again) {
      await m3d.fly('coin', D(T.fly + 140));
      await m3d.insertCoins(T.coins, D(T.coinDur), D(T.coinGap), (i) => {
        if (i % 2 === 0) sound('drop', { rate: 2.1 + (i % 7) * 0.06, gain: 0.5 });
      });
      if (!live()) return;
    }
    await m3d.fly('handle', D(T.fly));
    sound('rattle', { gain: 0.9, rate: xl ? 1.6 : 1.35 });
    let p = m3d.projectPoint(m3d.handleCenter);
    const heat = document.createElement('i');
    heat.className = 'spin-heat';
    heat.style.setProperty('--x', `${p.x}px`);
    heat.style.setProperty('--y', `${p.y}px`);
    overlay.appendChild(heat);
    const rim0 = Math.min(innerWidth, innerHeight) * 0.24;
    let rim = rim0;
    const dist0 = m3d.camera.position.distanceTo(m3d.handleCenter);
    const aura = document.createElement('i');
    aura.className = 'spin-aura';
    aura.dataset.tier = tier;
    const place = () => (aura.style.translate = `calc(${p.x}px - 50%) calc(${p.y}px - 50%)`);
    aura.style.setProperty('--r', `${rim0}px`);
    place();
    overlay.appendChild(aura);
    const setK = (k) => aura.style.setProperty('--k', k.toFixed(3));
    // 빛줄기는 손잡이를 반 속도로 따라 돌고, 카메라가 물러나도 손잡이에 붙어 있는다
    const follow = () => {
      if (!aura.isConnected) return;
      aura.style.rotate = `${-m3d.handle.rotation.z * 0.5}rad`;
      p = m3d.projectPoint(m3d.handleCenter);
      const s = dist0 / m3d.camera.position.distanceTo(m3d.handleCenter);
      rim = rim0 * s;
      place();
      aura.style.scale = s.toFixed(3);
      heat.style.setProperty('--x', `${p.x}px`);
      heat.style.setProperty('--y', `${p.y}px`);
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);

    // 기 모으는 소리는 뜸 들이기부터 손잡이가 다 돌 때까지 이어서 올라간다
    const rise = live() ? riser(D(T.charge + T.spin) / 1000, { big: xl }) : null;

    // 뜸 들이기: 손잡이를 뒤로 감으며 떨고, 바깥에서 빛이 모여든다
    const wind = xl ? 0.5 : 0.36;
    let lastPull = 0;
    await m3d.tween(D(T.charge), (k) => {
      m3d.handle.rotation.z = wind * ease.out(k) + Math.sin(k * (xl ? 90 : 60)) * 0.025 * k;
      setK(k * 0.35);
      heat.style.setProperty('--k', (k * 0.3).toFixed(3));
      const step = Math.floor(k * (xl ? 16 : 10));
      if (step > lastPull && live()) {
        lastPull = step;
        const a = Math.random() * Math.PI * 2;
        const d = rim * 1.9;
        fx?.sparks(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, {
          n: xl ? 6 : 4,
          color: xl && step % 2 ? '#c9a2ff' : '#ffe08a',
          rainbow: xl && step % 3 === 0,
          angle: a + Math.PI,
          spread: 0.25,
          speed: d * 2.2,
          life: 0.42,
          size: 2.2,
          gravity: 0,
        });
        if (step % 3 === 0) {
          sound('crank', { rate: 0.6 + k * 0.3, gain: 0.3 });
          vibrate([10]);
        }
        shake(stage, [1 + k * 2, 1 + k * 2, 90]);
      }
    }, ease.lin);
    if (!live()) {
      rise?.stop();
      heat.remove();
      aura.remove();
      return;
    }

    const total = T.turns * 4;
    await m3d.spinHandle(
      D(T.spin),
      T.turns,
      (n) => {
        if (!live()) return;
        const k = n / total;
        heat.style.setProperty('--k', (0.3 + k * 0.7).toFixed(3));
        setK(0.35 + k * 0.65);
        if (n % 2 === 0) sound('crank', { rate: 1 + k * 0.9, gain: 0.45 + k * 0.3 });
        if (k < 0.12) return;
        // 손잡이 테두리에서 도는 방향(시계 반대 접선)으로 갈려 나가는 불똥
        for (let j = 0; j < (xl ? 3 : 2); j++) {
          const a = Math.random() * Math.PI * 2;
          fx?.sparks(p.x + Math.cos(a) * rim, p.y + Math.sin(a) * rim, {
            n: Math.round(3 + k * (xl ? 14 : 8)),
            color: Math.random() < 0.3 + k * 0.4 ? '#fff4c2' : Math.random() < 0.5 ? '#ffb020' : '#ff6a00',
            angle: a - Math.PI / 2,
            spread: 0.9,
            speed: 420 + k * (xl ? 900 : 600),
            life: 0.5 + k * 0.3,
            size: 2.4 + k * (xl ? 3.4 : 2.4),
            gravity: 900,
          });
        }
        if (n % (xl ? 3 : 5) === 0) shake(stage, [1 + k * (xl ? 8 : 4), 1 + k * (xl ? 8 : 4), 120]);
      },
      ease.in,
    );
    if (!live()) {
      rise?.stop();
      heat.remove();
      aura.remove();
      return;
    }
    rise?.boom();
    heat.classList.add('boom');
    anim(heat, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 160, easing: EASE_OUT, fill: 'forwards' }).then(() => heat.remove());
    setK(1);
    anim(aura, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 560, easing: EASE_OUT, fill: 'forwards' }).then(() => aura.remove());
    for (let j = 0; j < (xl ? 3 : 1); j++) {
      fx?.sparks(p.x, p.y, {
        n: xl ? 70 : 60,
        color: ['#fff4c2', '#ffb020', '#ff6a00'][j % 3],
        speed: (xl ? 1300 : 900) * (1 - j * 0.15),
        life: 0.9 + j * 0.2,
        size: xl ? 4 : 3.2,
        gravity: 800,
      });
    }
    if (xl) fx?.sparks(p.x, p.y, { n: 50, rainbow: true, speed: 900, life: 1.2, size: 3, gravity: 300 });
    flash(overlay, xl, xl ? 0.45 : 0.28);
    shake(stage, xl ? [16, 18, 460] : [7, 9, 300]);
    shake(body, xl ? [10, 12, 420] : [4, 6, 260]);
    vibrate(xl ? [40, 30, 80] : [24]);
    sound('pop', { gain: 1.2, rate: 0.8 });
    await m3d.fly('front', D(T.fly));
  }

  /** 게이트에서 캡슐이 빠바박 쏟아진다 */
  async function pour() {
    await m3d.gate(true, D(110));
    m3d.fade(0.85, D(400), NEAR + 0.3);
    countEl.hidden = false;
    planSpots();
    const order = pourOrder(capN);
    const burstAt = Math.floor(capN * (xl ? 0.55 : 0.62));
    let burst = null;
    const flights = [];
    const gap = T.pour / capN;
    for (let i = 0; i < capN; i++) {
      if (!live()) break;
      flights[order[i]] = pourOne(order[i]);
      countNum.textContent = Math.max(1, Math.round(((i + 1) / capN) * results.length)).toLocaleString('ko-KR');
      if (i % (xl ? 4 : 3) === 0) sound('drop', { gain: 0.45, rate: xl ? 1.4 : 1.15 });
      if (xl && i % 8 === 0) shake(stage, [3, 4, 120]);
      if (i === burstAt) burst = open(flights);
      await wait(D(gap));
    }
    countNum.textContent = results.length.toLocaleString('ko-KR');
    anim(countEl, [{ opacity: 1 }, { opacity: 0 }], { duration: D(220), easing: EASE_OUT, fill: 'forwards' });
    await (burst || open(flights));
  }

  async function open(flights) {
    if (!live()) return;
    setLevel(best);
    impact({ scale: xl ? 0.7 : 0.55 });
    flash(overlay, false, tier === 'xl' ? 0.2 : 0.12);
    shake(body, tier === 'xl' ? [5, 7, 260] : [2, 4, 180]);
    vibrate(tier === 'xl' ? [14, 20, 14] : [10]);
    const gap = tier === 'xl' ? 13 : 36;
    const cards = [];
    const splits = [];
    let sparked = false;
    const n = Math.max(capN, front.length);
    for (let i = 0; i < n; i++) {
      if (!live()) return;
      let from = null;
      if (i < capN) {
        while (!flights[i] && live()) await wait(16);
        if (!live()) return;
        await flights[i];
        from = m3d.project(caps[i]);
        splits.push(m3d.split(caps[i], D(380)));
      }
      if (i < front.length) {
        cards.push(flyCard(i, from));
        const k = capRank(i);
        if (from && !sparked && rankIdx(k) >= rankIdx('SR')) {
          sparked = true;
          fx?.sparks(from.x, from.y, { n: tier === 'xl' ? 16 : 10, color: RANK_COLOR[k], rainbow: k === 'LR', speed: 300, life: 0.5, size: 2 });
        }
      }
      if (i < capN && i % (xl ? 3 : 1) === 0) capPop(i < 6 ? 1 : 0.7);
      await wait(D(gap));
    }
    await Promise.all([...cards, ...splits]);
    if (!live()) return;
    playReveal(best);
    play('summary', { gain: 0.65 });
  }

  (async () => {
    setLevel('N');
    stage?.classList.remove('dim');
    if (m3d) {
      await m3d.ready;
      if (aborted) return;
      m3d.removeLive();
      m3d.gatePivot.rotation.x = 0;
      m3d.dim(0);
      m3d.setIdle(false);
      m3d.mount(stage);
      m3d.setPose(m3d.pose('home'));
      // 머신 안 캡슐을 이번 결과의 높은 랭크 색으로 채워 둔다
      m3d.setGlobeRanks(parade.slice(0, m3d.globe?.length || 20).map(({ r }) => r.card.rank));
    }
    await new Promise((r) => requestAnimationFrame(r));
    if (aborted) return;
    layout();
    if (skipping) return finish();
    if (m3d) {
      await intro();
      await pour();
    } else await open([]);
    finish();
  })().catch((err) => {
    console.error('[bulk]', err);
    finish();
  });

  return {
    skip() {
      if (skipping || aborted) return;
      skipping = true;
      if (m3d) {
        m3d.skipping = true;
        m3d.finishAll();
      }
      stopAll();
      play('pop');
      playReveal(best);
      for (const a of [...running]) a.finish();
      for (const fn of [...pending]) fn();
    },
    abort() {
      aborted = true;
      skipping = true;
      stopAll();
      cleanup();
      io.disconnect();
      for (const a of [...running]) a.cancel();
      if (m3d) {
        m3d.finishAll();
        m3d.skipping = false;
        m3d.removeLive();
        m3d.setGlobeRanks(null);
      }
      fx?.clear();
      overlay.querySelectorAll('.op-flash, .spin-heat, .spin-aura').forEach((n) => n.remove());
    },
  };
}
