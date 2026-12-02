const NAMES = [
  'tap', 'pack_in', 'cut', 'charge', 'peak', 'tear', 'slide', 'glow', 'flip',
  'reveal_n', 'reveal_r', 'reveal_sr', 'reveal_ssr', 'reveal_ur', 'reveal_lr',
  'next', 'summary', 'fav', 'crank', 'rattle', 'drop', 'pop',
];

const BASE = `${import.meta.env.BASE_URL}sfx/`;
const ext = (() => {
  const a = document.createElement('audio');
  return a.canPlayType?.('audio/webm; codecs="opus"') ? 'webm' : 'mp3';
})();

let ctx = null;
let master = null;
let muted = false;
let stale = false;
let loading = null;
let raw = null;
const buffers = {};
const voices = new Set();
let noiseBuf = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  // 큰 연출에서 소리를 여러 겹 쌓아도 찢어지지 않게 눌러 준다
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.25;
  master.connect(comp).connect(ctx.destination);
  noiseBuf = null;
  return ctx;
}

/** 파일만 미리 받아 둔다. AudioContext는 사용자 입력 전에는 만들지 않는다. */
export function prefetch() {
  raw ||= Object.fromEntries(
    NAMES.map((n) => [
      n,
      fetch(`${BASE}${n}.${ext}`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    ]),
  );
  return raw;
}

function load() {
  if (loading || !ensure()) return loading;
  const files = prefetch();
  loading = Promise.all(
    NAMES.map((n) =>
      files[n]
        .then((b) => b && new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
        .then((buf) => {
          if (buf) buffers[n] = buf;
        })
        .catch(() => {}),
    ),
  );
  return loading;
}

/**
 * 브라우저 자동재생 정책: 사용자 입력에서 오디오를 깨운다.
 * iOS는 앱 전환 뒤 컨텍스트가 interrupted 이거나 running 인데도 무음이 되므로,
 * 백그라운드에 다녀오면 다음 입력에서 컨텍스트를 새로 만든다. 디코딩된 버퍼는 재사용된다.
 */
export function unlock() {
  if (stale && ctx) {
    stale = false;
    voices.clear();
    ctx.close().catch(() => {});
    ctx = null;
  }
  if (!ensure()) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  load();
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) {
    stopAll(0.02);
    ctx.suspend().catch(() => {});
    stale = true;
  } else {
    ctx.resume().catch(() => {});
  }
});
addEventListener('pagehide', () => {
  if (ctx) stale = true;
});

export function play(name, { rate = 1, gain = 1, delay = 0 } = {}) {
  if (muted || !ctx) return;
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
    return;
  }
  const buf = buffers[name];
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(master);
  src.start(ctx.currentTime + delay / 1000);
  const v = { src, g };
  voices.add(v);
  src.onended = () => voices.delete(v);
}

/** 연출 건너뛰기/닫기 때 울리던 소리를 짧게 줄인다. */
export function stopAll(fade = 0.08) {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const { src, g } of voices) {
    g.gain.setTargetAtTime(0, t, fade / 3);
    try {
      src.stop(t + fade);
    } catch {}
  }
  voices.clear();
}

export function setMuted(on) {
  muted = !!on;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02);
  if (muted) stopAll();
}

const REVEAL = {
  N: [['reveal_n']],
  R: [['reveal_n'], ['glow', { gain: 0.7 }]],
  SR: [['reveal_r'], ['glow']],
  SSR: [['reveal_ur', { gain: 1.4 }], ['reveal_ssr', { delay: 60 }], ['glow', { delay: 60 }]],
  UR: [['reveal_ur', { gain: 1.6, rate: 0.85 }], ['reveal_ssr', { rate: 1.12, delay: 60 }], ['glow', { delay: 40 }], ['reveal_sr', { gain: 2.4, delay: 200 }]],
  LR: [['reveal_ur', { gain: 1.8, rate: 0.75 }], ['reveal_lr', { delay: 40 }], ['glow', { rate: 1.2 }], ['reveal_sr', { gain: 2.6, delay: 240 }]],
};

/** 잠긴 머신·10연 해금: 자물쇠가 딸깍 풀리고 반짝 */
export function playUnlock() {
  const go = () => {
    play('pop', { rate: 1.35, gain: 1.1 });
    play('reveal_r', { delay: 70 });
    play('glow', { rate: 1.15, delay: 90 });
  };
  // confirm/alert 창이 닫힌 직후 iOS 는 컨텍스트가 잠깐 멈춰 있다
  if (ctx && !muted && ctx.state !== 'running') ctx.resume().then(go, () => {});
  else go();
}

export function playReveal(rank) {
  for (const [n, o] of REVEAL[rank] || REVEAL.N) play(n, o);
}

/* ── 50·500연속용 합성음: 파일 없이 Web Audio 로 만든다 ── */

const ready = () => !muted && ctx && ctx.state === 'running';

function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** 소스들을 voices 에 올려 stopAll(건너뛰기·닫기)로 같이 멈추게 한다 */
function track(g, ...srcs) {
  for (const src of srcs) {
    const v = { src, g };
    voices.add(v);
    src.onended = () => voices.delete(v);
  }
}

/**
 * 기가 모이는 소리: 톱니파 두 개(5도)와 바람 소리가 dur 초 동안 음높이·밝기·떨림이 함께 올라간다.
 * 돌려준 boom() 은 상승음을 끊고 impact 를 터뜨리고, stop() 은 조용히 끈다.
 */
export function riser(dur, { big = false } = {}) {
  const none = { boom: () => impact({ big }), stop() {} };
  if (!ready()) return none;
  const t0 = ctx.currentTime;
  const t1 = t0 + Math.max(0.3, dur);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(big ? 0.5 : 0.38, t1);
  out.connect(master);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 9;
  lp.frequency.setValueAtTime(180, t0);
  lp.frequency.exponentialRampToValueAtTime(big ? 7000 : 4800, t1);
  const trem = ctx.createGain();
  trem.gain.value = 0.6;
  lp.connect(trem).connect(out);

  const top = big ? 520 : 380;
  const oscs = [1, 1.5, 0.5].map((m, i) => {
    const o = ctx.createOscillator();
    o.type = i === 2 ? 'square' : 'sawtooth';
    o.frequency.setValueAtTime(55 * m, t0);
    o.frequency.exponentialRampToValueAtTime(top * m, t1);
    o.detune.value = (i - 1) * 9;
    o.connect(lp);
    return o;
  });

  // 떨림: 처음엔 느리게 일렁이다 끝으로 갈수록 빠르게
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(4, t0);
  lfo.frequency.exponentialRampToValueAtTime(big ? 34 : 26, t1);
  const depth = ctx.createGain();
  depth.gain.value = 0.4;
  lfo.connect(depth).connect(trem.gain);

  const ns = ctx.createBufferSource();
  ns.buffer = noise();
  ns.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(400, t0);
  bp.frequency.exponentialRampToValueAtTime(big ? 9000 : 7000, t1);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t0);
  ng.gain.exponentialRampToValueAtTime(big ? 0.55 : 0.4, t1);
  ns.connect(bp).connect(ng).connect(out);

  const srcs = [...oscs, lfo, ns];
  for (const s of srcs) s.start(t0);
  track(out, ...srcs);

  let done = false;
  const end = (fade) => {
    if (done) return;
    done = true;
    const t = ctx.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, fade / 3);
    for (const s of srcs) {
      try {
        s.stop(t + fade);
      } catch {}
    }
  };
  return {
    boom() {
      end(0.04);
      impact({ big });
    },
    stop() {
      end(0.15);
    },
  };
}

/**
 * 터지는 소리: 아래로 꺼지는 저음 + 폭발 같은 잡음 + 날카로운 균열음에 묵직한 효과음을 겹친다.
 * scale 로 크기를 줄여 작은 터짐(캡슐이 열리기 시작할 때)에도 쓴다.
 */
export function impact({ big = false, scale = 1 } = {}) {
  play('reveal_ur', { gain: (big ? 2 : 1.6) * scale, rate: big ? 0.62 : 0.72 });
  play('glow', { gain: 1.2 * scale, rate: 0.9 });
  if (big) play('reveal_sr', { gain: 2.2 * scale, delay: 120 });
  if (!ready()) return;
  const t = ctx.currentTime;
  const tail = (big ? 1.6 : 1.05) * Math.max(0.6, scale);

  const sub = (at, f0, gain) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(30, at + tail * 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain * scale, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + tail);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + tail + 0.05);
    track(g, o);
  };
  sub(t, 150, 1.1);
  if (big) sub(t + 0.13, 110, 0.9);

  const ns = ctx.createBufferSource();
  ns.buffer = noise();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(big ? 9000 : 6500, t);
  lp.frequency.exponentialRampToValueAtTime(220, t + tail * 0.8);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime((big ? 1 : 0.8) * scale, t + 0.008);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + tail);
  ns.connect(lp).connect(ng).connect(master);
  ns.start(t);
  ns.stop(t + tail + 0.05);
  track(ng, ns);

  const cr = ctx.createBufferSource();
  cr.buffer = noise();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2500;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.7 * scale, t);
  cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  cr.connect(hp).connect(cg).connect(master);
  cr.start(t, Math.random());
  cr.stop(t + 0.08);
  track(cg, cr);
}

/** 캡슐 하나가 팡 열리는 소리: 코르크 팝에 짧고 또렷한 딱 소리를 얹는다 */
export function capPop(gain = 1) {
  play('pop', { gain: 0.55 * gain, rate: 1.1 + Math.random() * 0.5 });
  if (!ready()) return;
  const t = ctx.currentTime;
  const ns = ctx.createBufferSource();
  ns.buffer = noise();
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800 + Math.random() * 2600;
  bp.Q.value = 2.5;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.9 * gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  ns.connect(bp).connect(g).connect(master);
  ns.start(t, Math.random() * 1.5);
  ns.stop(t + 0.07);
  track(g, ns);
}
