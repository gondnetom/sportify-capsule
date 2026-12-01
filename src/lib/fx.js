export const RANK_ORDER = ['N', 'R', 'SR', 'SSR', 'UR', 'LR'];

export const RANK_COLOR = {
  N: '#ffffff',
  R: '#4da3ff',
  SR: '#b56bff',
  SSR: '#ffc531',
  UR: '#ff2d4a',
  LR: '#ffffff',
};

/**
 * dur: 충전 길이(초) / promo: 빛이 몇 단계 아래 색부터 올라오는지 / focus: 암전+집중선
 * peak: 터지기 직전 멈춤 / text: 레어도 대문자 노출 시간 / stop: 히트스톱
 * shake: [가로px, 세로px, ms] / flash: 명암 플래시 / confetti: 종이 수 / vib: 진동 패턴
 */
export const JUICE = {
  N: { dur: 0.45, promo: 0, focus: false, peak: 0, text: 0, stop: 0, shake: [0, 2, 140], flash: false, confetti: 0, vib: [] },
  R: { dur: 0.6, promo: 0, focus: false, peak: 0, text: 0, stop: 40, shake: [0, 4, 180], flash: false, confetti: 0, vib: [12] },
  SR: { dur: 1.0, promo: 1, focus: false, peak: 0, text: 260, stop: 70, shake: [3, 6, 240], flash: false, confetti: 0, vib: [18] },
  SSR: { dur: 1.6, promo: 2, focus: true, peak: 180, text: 320, stop: 110, shake: [7, 9, 320], flash: true, confetti: 60, vib: [30, 30, 40] },
  UR: { dur: 2.4, promo: 3, focus: true, peak: 260, text: 380, stop: 160, shake: [11, 13, 420], flash: true, confetti: 110, vib: [40, 40, 80] },
  LR: { dur: 3.2, promo: 4, focus: true, peak: 360, text: 460, stop: 220, shake: [16, 18, 520], flash: true, confetti: 160, vib: [60, 40, 60, 40, 140] },
};

export const reduced =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rankIdx = (k) => RANK_ORDER.indexOf(k);

export function shake(el, [x, y, ms]) {
  if (reduced || !el || (!x && !y)) return;
  const n = 10;
  const frames = [];
  for (let i = 0; i <= n; i++) {
    const d = 1 - i / n;
    const dx = i === n ? 0 : (Math.random() * 2 - 1) * x * d;
    const dy = i === n ? 0 : (Math.random() * 2 - 1) * y * d;
    frames.push({ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` });
  }
  el.animate(frames, { duration: ms, easing: 'linear' });
}

export function flash(host, strong) {
  if (reduced || !host) return;
  const d = document.createElement('div');
  d.className = 'op-flash';
  host.appendChild(d);
  const kf = strong
    ? [
        { background: '#fff', opacity: 1 },
        { background: '#000', opacity: 0.5, offset: 0.14 },
        { background: '#fff', opacity: 0.85, offset: 0.28 },
        { background: '#000', opacity: 0.25, offset: 0.44 },
        { background: '#fff', opacity: 0.45, offset: 0.62 },
        { background: '#fff', opacity: 0 },
      ]
    : [
        { background: '#fff', opacity: 0.5 },
        { background: '#fff', opacity: 0 },
      ];
  d.animate(kf, { duration: strong ? 460 : 220, easing: 'linear' }).finished.then(
    () => d.remove(),
    () => d.remove(),
  );
}

export function vibrate(pattern) {
  if (reduced || !pattern || !pattern.length) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 지원하지 않는 기기 */
  }
}

const CONFETTI_COLORS = ['#ff0033', '#ffc531', '#4da3ff', '#b56bff', '#3ddc97', '#ffffff', '#ff7ab8'];

export class FxCanvas {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.ps = [];
    this.raf = 0;
    this.last = 0;
    this.tick = this.tick.bind(this);
    this.resize = this.resize.bind(this);
    addEventListener('resize', this.resize);
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.w = innerWidth;
    this.h = innerHeight;
    this.c.width = Math.round(this.w * dpr);
    this.c.height = Math.round(this.h * dpr);
    this.c.style.width = `${this.w}px`;
    this.c.style.height = `${this.h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  add(p) {
    this.ps.push(p);
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  sparks(x, y, o = {}) {
    const {
      n = 16,
      color = '#fff',
      speed = 420,
      spread = Math.PI * 2,
      angle = -Math.PI / 2,
      life = 0.6,
      size = 2,
      gravity = 900,
      rainbow = false,
    } = o;
    const count = reduced ? Math.ceil(n / 4) : n;
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.add({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        age: 0,
        life: life * (0.6 + Math.random() * 0.6),
        size: size * (0.6 + Math.random() * 0.8),
        color: rainbow ? `hsl(${Math.floor(Math.random() * 360)} 100% 72%)` : color,
        g: gravity,
      });
    }
  }

  confetti(n, o = {}) {
    if (reduced) return;
    const { x = this.w / 2, y = this.h * 0.4 } = o;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const s = 520 + Math.random() * 760;
      this.add({
        kind: 'conf',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        age: 0,
        life: 2.4 + Math.random() * 1.4,
        w: 6 + Math.random() * 6,
        h: 9 + Math.random() * 8,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14,
        ph: Math.random() * Math.PI * 2,
        vp: 6 + Math.random() * 8,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      });
    }
  }

  tick(now) {
    const dt = Math.min(1 / 30, (now - this.last) / 1000);
    this.last = now;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.w, this.h);
    const keep = [];
    for (const p of this.ps) {
      p.age += dt;
      if (p.age >= p.life) continue;
      if (p.kind === 'spark') {
        p.vx *= 1 - 2.6 * dt;
        p.vy = p.vy * (1 - 2.6 * dt) + p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const k = 1 - p.age / p.life;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * k + 0.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
      } else {
        p.vx *= 1 - 2.2 * dt;
        p.vy = p.vy * (1 - 2.2 * dt) + 460 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.ph += p.vp * dt;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(1, (p.life - p.age) / 0.5);
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.ph));
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      keep.push(p);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.ps = keep;
    this.raf = keep.length ? requestAnimationFrame(this.tick) : 0;
  }

  clear() {
    this.ps = [];
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ctx.clearRect(0, 0, this.w, this.h);
  }
}
