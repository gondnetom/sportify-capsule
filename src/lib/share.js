import { FOIL } from './core.js';
import { cachedArt } from './cover.js';
import { RANK_COLOR } from './fx.js';

const OUT_W = 1080;
const OUT_H = 1350;
const FONT = '"Pretendard JP", sans-serif';
const siteHost = () => (typeof location === 'undefined' ? '' : location.host);
const siteUrl = () => (typeof location === 'undefined' ? '' : `${location.origin}/`);

// 키링 원본(평면) 크기. 카드 비율은 app.css 의 --card-ratio 와 같다.
const CW = 640;
const CH = Math.round(CW / 0.7);
const PAD_X = 64;
const PAD_T = 150;
const PAD_B = 64;
const TW = CW + PAD_X * 2;
const TH = CH + PAD_T + PAD_B;
const OX = PAD_X;
const OY = PAD_T;
/** holo.css 의 px 값은 260px 카드 기준 */
const PX = CW / 260;

// 비스듬한 각도와 아크릴 두께
const YAW = (-22 * Math.PI) / 180;
const ROLL = (-5 * Math.PI) / 180;
const SCALE = 0.94;
const DEPTH = 1500;
const THICK = 24;

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const ell = (w, h, rx, ry) => ({ x: w * rx, y: h * ry });

/** core.js FOIL 의 linear-gradient 문자열을 캔버스 그라디언트로 */
function foilGrad(g, rank, x, y, w, h) {
  const m = /linear-gradient\((\d+)deg,(.*)\)$/.exec((FOIL[rank] || FOIL.N).foil);
  const a = (+m[1] * Math.PI) / 180;
  const stops = m[2].split(',').map((s) => s.trim().split(/\s+/));
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const gr = g.createLinearGradient(cx - (dx * len) / 2, cy - (dy * len) / 2, cx + (dx * len) / 2, cy + (dy * len) / 2);
  stops.forEach(([c, p], i) => gr.addColorStop(p ? parseFloat(p) / 100 : i / (stops.length - 1), c));
  return gr;
}

function titleBlock(g, text, maxW, u) {
  const full = String(text || '').replace(/\s+/g, ' ').trim();
  let size = 8 * u;
  const min = 4.4 * u;
  while (size > min) {
    g.font = `800 ${size}px ${FONT}`;
    if (g.measureText(full).width <= maxW) return { size, lines: [full] };
    const wrapped = wrapTwo(g, full, maxW);
    if (wrapped.fit) return { size, lines: wrapped.lines };
    size -= 0.35 * u;
  }
  g.font = `800 ${min}px ${FONT}`;
  return { size: min, lines: wrapTwo(g, full, maxW).lines };
}

function wrapTwo(g, text, maxW) {
  const chars = [...text];
  const lines = ['', ''];
  let i = 0;
  for (let li = 0; li < 2; li += 1) {
    while (i < chars.length) {
      const next = lines[li] + chars[i];
      if (lines[li] && g.measureText(next).width > maxW) break;
      lines[li] = next;
      i += 1;
    }
  }
  const fit = i >= chars.length;
  if (!fit) lines[1] = fitText(g, lines[1], maxW);
  return { fit, lines: lines.filter((line) => line) };
}

function fitText(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  const chars = [...text];
  while (chars.length && g.measureText(`${chars.join('')}…`).width > maxW) chars.pop();
  return `${chars.join('')}…`;
}

/** 단어 단위로 줄바꿈하고, 한 줄보다 긴 단어만 글자 단위로 자른다 */
function wrapLines(g, text, maxW, maxLines) {
  const lines = [];
  let cur = '';
  const push = () => {
    lines.push(cur.trimEnd());
    cur = '';
  };
  for (const word of text.replace(/\s+/g, ' ').trim().match(/\S+\s*/g) || []) {
    if (g.measureText(cur + word.trimEnd()).width <= maxW) {
      cur += word;
      continue;
    }
    if (cur) push();
    for (const ch of word) {
      if (cur && g.measureText(cur + ch).width > maxW) push();
      cur += ch;
    }
    if (lines.length >= maxLines) break;
  }
  if (cur) push();
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = fitText(g, `${lines[maxLines - 1]}…`, maxW);
  }
  return lines;
}

// 아크릴 판(카드 바깥 -4.6% / -4.2%)과 고리 탭
const PLATE = { x: OX - CW * 0.046, y: OY - CH * 0.042, w: CW * 1.092, h: CH * 1.084 };
const TAB_S = CW * 0.24;
const TAB = { x: OX + CW / 2 - TAB_S / 2, y: OY - CH * 0.145 };
const HOLE = { x: TAB.x + TAB_S / 2, y: TAB.y + TAB_S * 0.38, r: TAB_S * 0.38 * 0.49 };

function acrylicPath(g) {
  g.beginPath();
  g.roundRect(PLATE.x, PLATE.y, PLATE.w, PLATE.h, ell(PLATE.w, PLATE.h, 0.095, 0.07));
  g.roundRect(TAB.x, TAB.y, TAB_S, TAB_S, [TAB_S / 2, TAB_S / 2, TAB_S * 0.22, TAB_S * 0.22]);
}

function holePath(g) {
  g.moveTo(HOLE.x + HOLE.r, HOLE.y);
  g.arc(HOLE.x, HOLE.y, HOLE.r, 0, Math.PI * 2);
}

/** 두께를 그릴 때 쓰는 키링 실루엣(아크릴 판 + 탭, 고리 구멍은 뚫림) */
function drawSilhouette(color) {
  const c = canvas(TW, TH);
  const g = c.getContext('2d');
  g.fillStyle = color;
  acrylicPath(g);
  g.fill('nonzero');
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  holePath(g);
  g.fill();
  return c;
}

function drawAcrylic(g) {
  const { x, y, w, h } = PLATE;
  g.save();
  acrylicPath(g);
  g.clip();
  g.fillStyle = '#dff1fb1f';
  g.fillRect(0, 0, TW, TH);
  const a = (140 * Math.PI) / 180;
  const len = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
  const cx = x + w / 2;
  const cy = y + h / 2;
  const gr = g.createLinearGradient(
    cx - (Math.sin(a) * len) / 2,
    cy + (Math.cos(a) * len) / 2,
    cx + (Math.sin(a) * len) / 2,
    cy - (Math.cos(a) * len) / 2,
  );
  gr.addColorStop(0, '#ffffff66');
  gr.addColorStop(0.32, '#ffffff12');
  gr.addColorStop(0.58, '#ffffff08');
  gr.addColorStop(0.82, '#ffffff3d');
  gr.addColorStop(1, '#ffffff14');
  g.fillStyle = gr;
  g.fillRect(0, 0, TW, TH);

  // .acr::after 의 오른쪽 위 반사
  const sx = x + w * 0.34;
  const sy = y + h * 0.012;
  const sw = w * 0.64;
  const sh = h * 0.26;
  const sheen = g.createLinearGradient(sx + sw, sy, sx + sw * 0.55, sy + sh);
  sheen.addColorStop(0, '#ffffff5c');
  sheen.addColorStop(0.62, '#ffffff00');
  g.fillStyle = sheen;
  g.beginPath();
  g.roundRect(sx, sy, sw, sh, [0, ell(sw, sh, 0.4, 0.4), 0, ell(sw, sh, 1, 1)]);
  g.fill();

  g.strokeStyle = '#ffffffb3';
  g.lineWidth = 1.5 * PX * 2;
  acrylicPath(g);
  holePath(g);
  g.stroke();
  g.restore();

  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  holePath(g);
  g.fill();
  g.restore();
}

/** holo.css 의 카드 면을 그대로 옮긴다 */
function drawCard(g, ch, icon) {
  const rank = ch.rank;
  g.save();
  g.beginPath();
  g.roundRect(OX, OY, CW, CH, ell(CW, CH, 0.065, 0.046));
  g.fillStyle = foilGrad(g, rank, OX, OY, CW, CH);
  g.fill();

  const fx = OX + CW * 0.012;
  const fy = OY + CH * 0.012;
  const fw = CW * 0.976;
  const fh = CH * 0.976;
  const u = fw / 100;
  g.beginPath();
  g.roundRect(fx, fy, fw, fh, ell(fw, fh, 0.056, 0.04));
  g.clip();
  const base = g.createLinearGradient(0, fy, 0, fy + fh);
  base.addColorStop(0, '#1a1a1a');
  base.addColorStop(1, '#0c0c0c');
  g.fillStyle = base;
  g.fillRect(fx, fy, fw, fh);
  const top = g.createRadialGradient(fx + fw / 2, fy, 0, fx + fw / 2, fy, fw * 0.6);
  top.addColorStop(0, '#ffffff22');
  top.addColorStop(1, '#ffffff00');
  g.fillStyle = top;
  g.fillRect(fx, fy, fw, fh);

  // 헤더: 이름 + 랭크 태그
  const hh = 16.8 * u;
  const head = g.createLinearGradient(0, fy, 0, fy + hh);
  head.addColorStop(0, '#ffffff');
  head.addColorStop(1, '#e9e9e9');
  g.fillStyle = head;
  g.fillRect(fx, fy, fw, hh);
  g.fillStyle = '#0000001f';
  g.fillRect(fx, fy + hh - 0.6 * u, fw, 0.6 * u);

  g.textBaseline = 'middle';
  g.font = `900 ${5 * u}px ${FONT}`;
  const tagW = g.measureText(rank).width + 6 * u + 0.3 * u * rank.length;
  const tagH = 9.4 * u;
  const tagX = fx + fw - 4.5 * u - tagW;
  const tagY = fy + (hh - tagH) / 2;
  g.save();
  g.shadowColor = (FOIL[rank] || FOIL.N).glow;
  g.shadowBlur = 4.5 * u;
  g.shadowOffsetY = 1.5 * u;
  g.beginPath();
  g.roundRect(tagX, tagY, tagW, tagH, 2.6 * u);
  g.fillStyle = foilGrad(g, rank, tagX, tagY, tagW, tagH);
  g.fill();
  g.restore();
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.letterSpacing = `${0.3 * u}px`;
  g.fillText(rank, tagX + tagW / 2 + 0.15 * u, tagY + tagH / 2 + 0.2 * u);
  g.letterSpacing = '0px';

  g.textAlign = 'left';
  g.fillStyle = '#111';
  g.textBaseline = 'middle';
  const nameX = fx + 5.5 * u;
  const nameW = tagX - 3 * u - nameX;
  const title = titleBlock(g, ch.name, nameW, u);
  const lh = title.size * 1.15;
  const firstY = fy + hh / 2 - ((title.lines.length - 1) * lh) / 2;
  title.lines.forEach((line, i) => {
    g.font = `800 ${title.size}px ${FONT}`;
    g.fillText(line, nameX, firstY + i * lh);
  });

  // 썸네일
  const ax = fx;
  const ay = fy + hh;
  const aw = fw;
  const ah = fw;
  g.save();
  g.beginPath();
  g.rect(ax, ay, aw, ah);
  g.clip();
  g.fillStyle = '#222';
  g.fillRect(ax, ay, aw, ah);
  if (icon) {
    const k = Math.max(aw / icon.naturalWidth, ah / icon.naturalHeight);
    const iw = icon.naturalWidth * k;
    const ih = icon.naturalHeight * k;
    g.drawImage(icon, ax + (aw - iw) / 2, ay + (ah - ih) / 2, iw, ih);
  } else {
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `900 ${ah * 0.42}px ${FONT}`;
    g.fillText([...ch.name][0] || '?', ax + aw / 2, ay + ah / 2);
    g.textAlign = 'left';
  }
  g.restore();
  g.strokeStyle = '#ffffff1f';
  g.lineWidth = 1.6 * u;
  g.beginPath();
  g.rect(ax, ay, aw, ah);
  g.stroke();

  // 소개
  g.textBaseline = 'middle';
  const descX = fx + 5.5 * u;
  const labelY = ay + ah + 3.4 * u;
  g.font = `700 ${3.4 * u}px ${FONT}`;
  g.fillStyle = '#8d8d8d';
  g.fillText('아티스트', descX, labelY);
  g.font = `700 ${5.2 * u}px ${FONT}`;
  g.fillStyle = '#fff';
  g.fillText(fitText(g, ch.artist || '미상', fw - 11 * u), descX, labelY + 6.4 * u);

  const footY = fy + fh - 4.2 * u;
  g.textBaseline = 'middle';
  g.font = `500 ${3.4 * u}px ${FONT}`;
  g.fillStyle = '#9a9a9a';
  g.textAlign = 'left';
  g.fillText(fitText(g, `청취지수 ${ch._listenText || '0'}`, fw * 0.62), fx + 5.5 * u, footY);
  g.textAlign = 'right';
  g.fillText(fitText(g, ch._packName, fw * 0.32), fx + fw - 5.5 * u, footY);
  g.textAlign = 'left';

  // 빛 반사 (카드 면 위 .glare / .shine 느낌)
  const glare = g.createRadialGradient(fx + fw * 0.22, fy + fh * 0.18, 0, fx + fw * 0.22, fy + fh * 0.18, fw * 0.9);
  glare.addColorStop(0, '#ffffff30');
  glare.addColorStop(0.35, '#ffffff0a');
  glare.addColorStop(1, '#ffffff00');
  g.fillStyle = glare;
  g.fillRect(fx, fy, fw, fh);
  if (!['N', 'R'].includes(rank)) {
    g.globalCompositeOperation = 'overlay';
    const sh = g.createLinearGradient(fx, fy + fh, fx + fw, fy);
    ['#ff6b6b', '#ffe66d', '#4ecdc4', '#45b7d1', '#a78bfa', '#ff6b6b'].forEach((c, i, a) =>
      sh.addColorStop(i / (a.length - 1), `${c}${rank === 'SR' || rank === 'SSR' ? '40' : '5c'}`),
    );
    g.fillStyle = sh;
    g.fillRect(fx, fy, fw, fh);
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
}

/**
 * 세로축(Y)으로 돌린 원근 투영. 세로 한 줄씩 옮기면 정확한 원근이 된다.
 * 출력 픽셀 열마다 원본 열을 역산하므로 줄 사이 틈이나 겹침이 없다.
 */
function project(dst, src, { cx, cy, z = 0, dy = 0 }) {
  const g = dst.getContext('2d');
  const sin = Math.sin(YAW);
  const cos = Math.cos(YAW);
  const pz = z * SCALE;
  const srcX = (X) => {
    const xs = X - cx;
    const px = (DEPTH * pz * sin + xs * pz * cos - xs * DEPTH) / (xs * sin - DEPTH * cos);
    return px / SCALE + src.width / 2;
  };
  const fAt = (sx) => {
    const px = (sx - src.width / 2) * SCALE;
    return DEPTH / (DEPTH - (-px * sin + pz * cos));
  };
  const half = (src.width / 2) * SCALE * 1.2;
  for (let X = Math.floor(cx - half); X < Math.ceil(cx + half); X++) {
    const a = srcX(X);
    const b = srcX(X + 1);
    if (b <= 0 || a >= src.width) continue;
    const s0 = Math.max(0, a);
    const s1 = Math.min(src.width, b);
    if (s1 - s0 <= 0) continue;
    const h = src.height * SCALE * fAt((s0 + s1) / 2);
    g.drawImage(src, s0, 0, s1 - s0, src.height, X, cy - h / 2 + dy, 1, h);
  }
}

async function renderKeyring(ch) {
  await Promise.all(
    ['400', '600', '800', '900'].map((w) => document.fonts?.load(`${w} 20px "Pretendard JP"`).catch(() => {})),
  );
  const [icon, logo] = await Promise.all([
    (cachedArt(ch.id) || ch._icon) ? loadImg(cachedArt(ch.id) || ch._icon) : null,
    loadImg(`${import.meta.env.BASE_URL}logo.svg`),
  ]);

  const flat = canvas(TW, TH);
  const fg = flat.getContext('2d');
  drawAcrylic(fg);
  drawCard(fg, ch, icon);

  // 기울인 키링을 회전 전 좌표계에서 먼저 만든다
  const PW = 1000;
  const PH = 1200;
  const pcx = PW / 2;
  const pcy = PH / 2;
  const proj = canvas(PW, PH);

  // 두께: 뒤에서부터 실루엣을 겹친 뒤 앞면 실루엣 자리는 비워서 옆면만 남긴다
  const edge = canvas(PW, PH);
  const sil = drawSilhouette('#b4d3e3');
  for (let z = -THICK; z < 0; z += 2) project(edge, sil, { cx: pcx, cy: pcy, z, dy: -z * 0.22 });
  const eg = edge.getContext('2d');
  eg.globalCompositeOperation = 'source-atop';
  const shade = eg.createLinearGradient(0, 0, PW, 0);
  shade.addColorStop(0, '#f2fbff');
  shade.addColorStop(0.5, '#a9cadc');
  shade.addColorStop(1, '#8fb4c8');
  eg.fillStyle = shade;
  eg.globalAlpha = 0.75;
  eg.fillRect(0, 0, PW, PH);
  eg.globalAlpha = 1;
  eg.globalCompositeOperation = 'destination-out';
  project(edge, drawSilhouette('#000'), { cx: pcx, cy: pcy });

  const pg = proj.getContext('2d');
  pg.globalAlpha = 0.9;
  pg.drawImage(edge, 0, 0);
  pg.globalAlpha = 1;
  project(proj, flat, { cx: pcx, cy: pcy });

  // 배경
  const out = canvas(OUT_W, OUT_H);
  const g = out.getContext('2d');
  const col = ch.rank === 'LR' ? '#c9a2ff' : RANK_COLOR[ch.rank] || '#888';
  g.fillStyle = '#0f0f0f';
  g.fillRect(0, 0, OUT_W, OUT_H);
  const glow = g.createRadialGradient(OUT_W / 2, OUT_H * 0.46, 40, OUT_W / 2, OUT_H * 0.46, OUT_W * 0.8);
  glow.addColorStop(0, `${col}66`);
  glow.addColorStop(0.55, `${col}14`);
  glow.addColorStop(1, '#0f0f0f00');
  g.fillStyle = glow;
  g.fillRect(0, 0, OUT_W, OUT_H);
  const floor = g.createRadialGradient(OUT_W / 2, OUT_H * 0.86, 0, OUT_W / 2, OUT_H * 0.86, OUT_W * 0.42);
  floor.addColorStop(0, '#00000080');
  floor.addColorStop(1, '#00000000');
  g.fillStyle = floor;
  g.fillRect(0, 0, OUT_W, OUT_H);

  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';

  g.save();
  g.translate(OUT_W / 2, OUT_H * 0.47);
  g.rotate(ROLL);
  g.shadowColor = '#000000b3';
  g.shadowBlur = 60;
  g.shadowOffsetY = 40;
  g.drawImage(proj, -pcx, -pcy);
  g.restore();

  const brand = 'Sportify 캡슐 가챠';
  g.font = `800 38px ${FONT}`;
  const tw = g.measureText(brand).width;
  const ls = 58;
  const by = OUT_H - 104;
  const bx = OUT_W / 2 + (logo ? (ls + 14) / 2 : 0);
  if (logo) g.drawImage(logo, bx - tw / 2 - ls - 14, by - ls / 2 - 13, ls, ls);
  g.fillStyle = '#fff';
  g.fillText(brand, bx, by);
  g.font = `600 28px ${FONT}`;
  g.fillStyle = '#9a9a9a';
  g.letterSpacing = '1px';
  g.fillText(siteHost(), OUT_W / 2, OUT_H - 70);
  g.letterSpacing = '0px';

  return new Promise((resolve) => out.toBlob(resolve, 'image/jpeg', 0.92));
}

const cache = new Map();

/** 공유 버튼을 누르기 전에 이미지를 만들어 둔다. iOS 는 탭 후 오래 기다리면 공유 시트를 막는다. */
export function prepareShare(ch) {
  if (!cache.has(ch.id)) {
    if (cache.size > 6) cache.delete(cache.keys().next().value);
    cache.set(
      ch.id,
      renderKeyring(ch).catch(() => null),
    );
  }
  return cache.get(ch.id);
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/**
 * 키링 공유: 기울인 키링 이미지 + 링크.
 * 이미지 첨부 공유가 안 되면 링크만 공유하고, 공유 시트가 없으면 이미지 저장 + 링크 복사.
 * 반환: 'shared' | 'saved' | 'copied' | 'retry' | 'cancel' | 'fail'
 */
export async function shareKeyring(ch) {
  const url = siteUrl();
  const text = `[${ch.rank}] ${ch.artist ? `${ch.artist} - ` : ''}${ch.name} 뽑았다!`;
  const name = `keyring-${ch.rank}.jpg`;
  // 인스타 스토리는 공유 시트로 받은 글·링크를 버린다. 링크 스티커에 붙여 넣도록 탭한 순간(첫 await 전)에 복사해 둔다
  const linkCopied = navigator.share && navigator.clipboard ? navigator.clipboard.writeText(url).then(() => true, () => false) : null;
  try {
    const blob = await prepareShare(ch);
    const file = blob && new File([blob], name, { type: 'image/jpeg' });
    if (navigator.share) {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Sportify 캡슐 가챠', text: `${text}\n${url}` });
      } else {
        await navigator.share({ title: 'Sportify 캡슐 가챠', text, url });
      }
      await linkCopied;
      return 'shared';
    }
    if (blob) download(blob, name);
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return blob ? 'saved' : 'copied';
  } catch (err) {
    if (err?.name === 'AbortError') return 'cancel';
    return err?.name === 'NotAllowedError' ? 'retry' : 'fail';
  }
}
