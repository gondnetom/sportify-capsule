import { JUICE, RANK_COLOR, rankIdx, shake, flash, vibrate } from './fx.js';
import { FOIL } from './core.js';
import { readyCover } from './cover.js';
import { bindHolo } from './holo.js';
import { ease } from './machine3d.js';
import { play, playReveal, stopAll } from './sfx.js';

const CARD_ZOOM = 1.5;
/** 키링 아래 채널 보기 / 즐겨찾기 / 공유하기 줄이 차지하는 높이(간격 포함) */
const LINKS_H = 96;
const sparkColor = (k) => (k === 'N' ? '#ffffff' : RANK_COLOR[k]);

/**
 * 캡슐 가챠 연출.
 * cinematic: 동전 투입 → 손잡이 클로즈업 → 1바퀴 (드르륵 소리) → 게이트 클로즈업, 열리며 캡슐 등장 → 앞에서 둥실 → 탭하면 열림
 * 빠른 연출: 손잡이 한 바퀴 → 게이트에서 쏙 → 바로 눈앞. holdAt(rank) 가 참이면 캡슐에서 멈추고 탭을 기다린다.
 * 10연속: 동전 10개 → 돌리기 10번, 캡슐 10개 슈슉 → 한 번에 열리며 요약.
 */
export function runCapsule({ overlay, body, fxLayer, fx, m3d, stage, results, cardHtml, cinematic, again = false, holdAt, onFinish }) {
  let skipping = false;
  let aborted = false;
  let hurry = false;
  let tapHook = null;
  const pending = new Set();

  const live = () => !skipping && !aborted;
  const D = (ms) => (hurry ? ms * 0.35 : ms);
  const sound = (name, opt) => live() && play(name, opt);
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
  const waitTap = () =>
    new Promise((resolve) => {
      if (!live()) return resolve();
      const done = () => {
        pending.delete(done);
        if (tapHook === done) tapHook = null;
        resolve();
      };
      tapHook = done;
      pending.add(done);
    });
  const running = new Set();
  const anim = (el, kf, opt) => {
    if (aborted) return Promise.resolve();
    const a = el.animate(kf, opt);
    if (skipping) a.finish();
    running.add(a);
    return a.finished.catch(() => {}).finally(() => running.delete(a));
  };

  const best = results.reduce((b, r) => (rankIdx(r.card.rank) > rankIdx(b) ? r.card.rank : b), 'N');
  const multi = results.length > 1;

  body.innerHTML = `
    <div class="op-scene cap-scene">
      <p class="op-hint" hidden></p>
    </div>
    <div class="op-actions"></div>`;
  const scene = body.querySelector('.op-scene');
  const hint = body.querySelector('.op-hint');
  const sayHint = (text) => {
    hint.textContent = text;
    hint.hidden = !text;
  };

  const setLevel = (k) => {
    if (aborted) return;
    fxLayer.style.setProperty('--lc', RANK_COLOR[k]);
    fxLayer.style.setProperty('--lv', String(rankIdx(k)));
    fxLayer.className = `op-fx c-${k}`;
  };
  const focus = (on) => !aborted && fxLayer.classList.toggle('focus', on);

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
      { duration: 560, easing: 'cubic-bezier(.2,.8,.3,1)' },
    ).finished.then(
      () => d.remove(),
      () => d.remove(),
    );
  }

  /** SR 이상 캡슐: 열기 전부터 주변에 빛 고리(SR) + 회전 빛줄기·반짝이(SSR 이상). 해제 함수를 돌려준다 */
  const auras = new Set();
  function aura(cap, k) {
    const lv = rankIdx(k);
    if (lv < 2 || !live()) return;
    const { x, y, r } = m3d.screenCircle(cap);
    const sr = stage.getBoundingClientRect();
    const el = document.createElement('i');
    el.className = `cap-aura a-${k}`;
    el.style.cssText = `left:${x - sr.left}px;top:${y - sr.top}px;--r:${r}px;--c:${sparkColor(k)}`;
    stage.appendChild(el);
    const timer =
      lv >= 3 &&
      setInterval(() => {
        const a = Math.random() * Math.PI * 2;
        fx.sparks(x + Math.cos(a) * r, y + Math.sin(a) * r, {
          n: lv - 1,
          color: sparkColor(k),
          rainbow: k === 'LR',
          speed: 60 + lv * 15,
          life: 0.7,
          size: 1.8,
          gravity: -160,
        });
      }, lv >= 4 ? 260 : 420);
    const stop = () => {
      clearInterval(timer);
      el.remove();
      auras.delete(stop);
    };
    auras.add(stop);
  }
  const clearAuras = () => [...auras].forEach((s) => s());

  function rankText(k) {
    const d = document.createElement('div');
    d.className = 'op-rk';
    d.textContent = k;
    d.style.setProperty('--foil', (FOIL[k] || FOIL.N).foil);
    d.style.setProperty('--g', RANK_COLOR[k]);
    overlay.appendChild(d);
    return d;
  }

  // 화면 어디를 눌러도 탭으로 친다. 건너뛰기·닫기 같은 버튼만 뺀다
  const onClick = (e) => {
    if (e.target.closest('button, a')) return;
    if (tapHook) tapHook();
    else if (!hurry && live()) {
      hurry = true;
      m3d.finishAll();
    } else if (live() && m3d.coins.size) m3d.finishAll();
  };
  const onKey = (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (e.target.closest?.('.op-actions, .overlay-top')) return;
    e.preventDefault();
    onClick(e);
  };
  overlay.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);

  const crank = (turns = 1, rate = 1) => (n) => sound('crank', { rate: rate * (n % 4 === 3 ? 0.85 : 1), gain: 0.9 });

  /** 손잡이 돌리기 + 드르륵 소리 */
  async function turn(dur, rate = 1) {
    sound('rattle', { rate: Math.min(1.6, rate), gain: 0.8 });
    await m3d.spinHandle(D(dur), 1, crank(1, rate));
  }

  /** 앞쪽에 띄울 캡슐 위치 */
  const FRONT = 0.38 / 0.56;
  const front = () => m3d.ahead(FRONT, 0, 0.1);
  const veilAt = () => m3d.fit(FRONT) + 0.45;

  /** 10연: 카메라 앞 격자 위치. 캡슐을 작게 만들어 카메라 가까이 둬서 머신보다 확실히 앞에 뜬다 */
  const TEN_SCALE = 0.36;
  function slots(n) {
    const cols = 5;
    const rows = Math.ceil(n / cols);
    const cam = m3d.camera;
    const hH = Math.tan((cam.fov * Math.PI) / 360);
    const hW = hH * cam.aspect;
    const cell = (d) => Math.min((2 * hW * d) / cols, (1.5 * hH * d) / rows);
    const d = (0.38 * TEN_SCALE) / (0.55 * cell(1));
    const cw = (2 * hW * d) / cols;
    // 결과 카드 격자와 같은 줄 간격 (카드 칸은 너비의 약 1.4배 높이)
    const ch = Math.min((1.5 * hH * d) / rows, cw * 1.4);
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = (c - (cols - 1) / 2) * cw;
      const y = ((rows - 1) / 2 - r) * ch + hH * d * 0.1;
      out.push(cam.localToWorld(cam.position.clone().set(x, y, -d)));
    }
    out.dist = d;
    return out;
  }

  /** 캡슐이 갈라지고 키링(카드)이 튀어나온다 */
  async function openOne(cap, r) {
    const k = r.card.rank;
    const lv = rankIdx(k);
    const Jc = JUICE[k];
    clearAuras();
    if (lv >= 2 && live()) {
      sound('reveal_sr', { gain: 1.6 + lv * 0.3 });
      vibrate([10 + lv * 6]);
      if (Jc.focus) focus(true);
      await m3d.jiggle(cap, D(380 + lv * 140), 1);
    }
    let rk = null;
    if (Jc.text && live()) {
      rk = rankText(k);
      await wait(Jc.text);
    }
    const from = m3d.project(cap);
    sound('pop', { gain: 1.2 });
    const split = m3d.split(cap, D(420));
    await wait(D(110));
    if (rk) {
      rk.classList.add('out');
      setTimeout(() => rk.remove(), 220);
    }
    setLevel(k);
    stage.classList.add('dim');

    const quick = lv < 2 && !holdAt(k);
    await readyCover(r.card);
    const wrap = document.createElement('div');
    wrap.className = 'op-cards kr-pop';
    wrap.innerHTML = cardHtml(r);
    scene.appendChild(wrap);
    const sr = scene.getBoundingClientRect();
    const big = Math.max(
      1,
      Math.min(CARD_ZOOM, ((scene.clientHeight - LINKS_H) * 0.8) / wrap.offsetHeight, (scene.clientWidth * 0.84) / wrap.offsetWidth),
    );
    const dx = from.x - (sr.left + sr.width / 2);
    // 위쪽 고리만큼 아래로 내려 키링 전체가 가운데 오게 하고, 아래 버튼 줄 자리만큼 위로 올린다
    const lift = wrap.offsetHeight * 0.05 * big - LINKS_H / 2;
    const dy = from.y - (sr.top + sr.height / 2) - lift;
    wrap.style.marginTop = `${lift}px`;
    const pop = anim(
      wrap,
      [
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.12) rotate(-30deg)`, opacity: 0.4 },
        { transform: `translate(-50%, -50%) scale(${big * 1.06}) rotate(6deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(-50%, -50%) scale(${big}) rotate(-3deg)`, offset: 0.82 },
        { transform: `translate(-50%, -50%) scale(${big}) rotate(0deg)`, opacity: 1 },
      ],
      { duration: skipping ? 1 : quick ? 440 : 620, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' },
    );

    if (live()) {
      playReveal(k);
      if (Jc.flash) flash(overlay, true);
      else if (lv >= 1) flash(overlay, false);
      shake(body, Jc.shake);
      vibrate(Jc.vib);
      fx.sparks(from.x, from.y, {
        n: 12 + lv * 14,
        color: sparkColor(k),
        rainbow: k === 'LR',
        speed: 340 + lv * 110,
        life: 0.75,
        size: 2.2,
        gravity: 500,
      });
      if (Jc.confetti) fx.confetti(Jc.confetti, { x: sr.left + sr.width / 2, y: sr.top + sr.height * 0.3 });
      if (lv >= 2) ring(sr.left + sr.width / 2, sr.top + sr.height / 2, k);
    }
    await Promise.all([pop, split]);
    await wait(quick ? Jc.stop : Jc.stop + 160);
    focus(false);
    const holo = wrap.querySelector('.holo-card');
    if (holo) bindHolo(holo, { follow: true });
  }

  async function showSummary() {
    if (aborted) return;
    await Promise.all(results.map((r) => readyCover(r.card)));
    scene.querySelector('.op-grid')?.remove();
    const grid = document.createElement('div');
    grid.className = 'op-grid';
    grid.innerHTML = results
      .map((r, i) => `<div class="cell" style="--i:${i}"><div class="cell-inner">${cardHtml(r)}</div></div>`)
      .join('');
    scene.appendChild(grid);
    grid.querySelectorAll('.holo-card').forEach(bindHolo);
    setLevel(best);
    sound('summary', { gain: 0.8 });
  }

  async function single() {
    const r = results[0];
    const k = r.card.rank;
    let cap;
    if (cinematic) {
      await m3d.fly('coin', D(800));
      await m3d.insertCoin(D(1300), () => sound('drop', { rate: 2.2, gain: 0.9 }));
      await wait(D(320));
      await m3d.fly('handle', D(750));
      await wait(D(120));
      await turn(1400);
      await m3d.fly('gate', D(700));
      sound('slide', { gain: 0.6 });
      await m3d.gate(true, D(420));
      cap = m3d.spawn(k);
      sound('drop', { gain: 1.1 });
      await m3d.rollOut(cap, D(560));
      sound('drop', { gain: 0.7, rate: 1.2 });
      await wait(D(220));
      sound('next', { gain: 0.6 });
      await Promise.all([m3d.moveTo(cap, front(), D(700), ease.inOut, 3.5), m3d.fade(1, D(700), veilAt())]);
    } else {
      const q = holdAt(k) ? 1 : 0.7;
      if (!again) await m3d.insertCoin(D(620 * q), () => sound('drop', { rate: 2.2, gain: 0.8 }));
      await turn(420 * q, 1.4 / q);
      await m3d.gate(true, D(150 * q));
      cap = m3d.spawn(k);
      sound('drop', { gain: 1 });
      await m3d.rollOut(cap, D(190 * q));
      sound('next', { gain: 0.6 });
      await Promise.all([m3d.moveTo(cap, front(), D(340 * q), ease.out, 3), m3d.fade(1, D(340 * q), veilAt())]);
    }
    if (!live()) return openOne(cap, r);
    aura(cap, k);
    if (cinematic || holdAt(k)) {
      sayHint('캡슐을 탭해서 열기');
      await waitTap();
      sayHint('');
    }
    await openOne(cap, r);
  }

  async function ten() {
    if (!again) {
      await m3d.fly('coin', D(520));
      await m3d.insertCoins(results.length, D(560), D(120), (i) => sound('drop', { rate: 2.1 + i * 0.04, gain: 0.75 }));
      await m3d.fly('front', D(560));
    }
    const pos = slots(results.length);
    await m3d.gate(true, D(180));
    const caps = [];
    const flights = [];
    // 한 바퀴 돌 때마다 반 바퀴 지점에서 캡슐 하나가 튀어나온다
    for (let i = 0; i < results.length; i++) {
      const spin = turn(360, 1.5);
      await wait(D(180));
      const c = m3d.spawn(results[i].card.rank);
      c.scale.setScalar(0.6);
      c.rotation.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2);
      caps.push(c);
      sound('next', { gain: 0.55, rate: 0.9 + i * 0.04 });
      sound('drop', { gain: 0.6, rate: 1 + i * 0.03 });
      flights.push(
        m3d.moveTo(c, pos[i], D(420), ease.out, 4),
        m3d.tween(D(420), (k) => c.scale.setScalar(0.6 + (TEN_SCALE - 0.6) * k), ease.out),
      );
      await spin;
    }
    await Promise.all([...flights, m3d.fade(0.9, D(260), pos.dist + 0.3)]);
    caps.forEach((c) => aura(c, c.userData.rank));
    const top = rankIdx(best);
    if (live() && holdAt(best)) {
      hint.classList.add('low');
      sayHint('탭해서 한 번에 열기');
      await waitTap();
      sayHint('');
      hint.classList.remove('low');
    }
    if (top >= 2 && live()) {
      sound('reveal_sr', { gain: 1.6 + top * 0.3 });
      if (JUICE[best].focus) focus(true);
      await Promise.all(caps.map((c) => m3d.jiggle(c, D(380 + top * 120), 1)));
    }
    sound('pop', { gain: 1.3 });
    clearAuras();
    if (live()) {
      flash(overlay, top >= 3, 0.25);
      shake(body, JUICE[best].shake);
      vibrate(JUICE[best].vib);
      for (const c of caps) {
        const p = m3d.project(c);
        fx.sparks(p.x, p.y, { n: 8, color: sparkColor(c.userData.rank), rainbow: c.userData.rank === 'LR', speed: 300, life: 0.6 });
      }
      playReveal(best);
    }
    await Promise.all(caps.map((c) => m3d.split(c, D(420))));
    focus(false);
    stage.classList.add('dim');
    showSummary();
  }

  function cleanup() {
    overlay.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    tapHook = null;
    clearAuras();
  }

  function finish() {
    if (aborted) return;
    cleanup();
    m3d.skipping = false;
    if (hint.isConnected) sayHint('');
    onFinish?.({ best });
  }

  (async () => {
    setLevel('N');
    stage.classList.remove('dim');
    await m3d.ready;
    if (aborted) return;
    m3d.removeLive();
    m3d.gatePivot.rotation.x = 0;
    m3d.dim(0);
    m3d.setIdle(false);
    m3d.mount(stage);
    // 첫 1회 뽑기와 연속 뽑기는 홈 시점에서 투입구로 날아가 동전부터 넣는다. 1회 다시 뽑기는 정면에서 바로 동전을 넣는다
    m3d.setPose(m3d.pose(cinematic || (multi && !again) ? 'home' : 'front'));
    if (skipping) m3d.skipping = true;
    if (multi) await ten();
    else await single();
    finish();
  })().catch((err) => console.error('[capsule]', err));

  return {
    skip() {
      if (skipping || aborted) return;
      skipping = true;
      m3d.skipping = true;
      stopAll();
      play('pop');
      playReveal(best);
      fx.clear();
      clearAuras();
      overlay.querySelectorAll('.op-rk').forEach((n) => n.remove());
      focus(false);
      m3d.finishAll();
      for (const a of [...running]) a.finish();
      for (const fn of [...pending]) fn();
    },
    abort() {
      aborted = true;
      skipping = true;
      stopAll();
      cleanup();
      for (const fn of [...pending]) fn();
      m3d.finishAll();
      m3d.skipping = false;
      m3d.removeLive();
      fx.clear();
      overlay.querySelectorAll('.op-rk, .op-ring, .op-flash').forEach((n) => n.remove());
    },
  };
}
