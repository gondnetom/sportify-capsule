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

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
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
