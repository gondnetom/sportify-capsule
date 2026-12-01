import '../styles/fonts.css';
import * as THREE from 'three';
import { Machine3D } from '../lib/machine3d.js';
import { PACKS } from '../lib/core.js';
import logoUrl from '../../Logo/Youtuber Capsule Gatcha.png?url';

/**
 * 링크 미리보기(OGP) 이미지 설정. 여기만 고치고 `npm run ogp` 를 돌리면 public/ogp.jpg 가 다시 만들어진다.
 * 3D 좌표는 머신 기준(바닥 y=0, 앞쪽 +z, 오른쪽 +x, 머신 높이 약 2.9).
 */
export const OGP = {
  width: 1200,
  height: 630,
  bg: '#0f0f0f',
  glow: ['#ff00332e', '#3ea6ff14'],
  logoSide: 'left',
  logo: { x: 72, y: 104, size: 92, name: 'Youtuber', sub: '캡슐 가챠' },
  catchphrase: ['최애를', '뽑을때까지 가챠!'],
  pill: '몇번이든 도전하자!',
  domain: 'ytcapsule.fun',
  machine: {
    pack: 'game',
    shiftX: 300,
    target: [0.1, 1.25, 0.4],
    dir: [0.55, 0.22, 1],
    distance: 7.0,
  },
  // rot 의 x·z 를 작게 두면 색 있는 아래쪽 반이 보인다.
  // pos 대신 at: [이미지 x, y](px) + depth(카메라와의 거리) 로 두면 카메라 가까이 크게 보이는 캡슐이 된다.
  capsules: [
    { rank: 'SSR', at: [1105, 520], depth: 3.2, rot: [0.35, 0.9, -0.3], scale: 1 },
    { rank: 'LR', at: [655, 150], depth: 3.6, rot: [0.45, 2.4, 0.35], scale: 1 },
    { rank: 'UR', at: [615, 548], depth: 4.2, rot: [0.25, 0.2, 0.4], scale: 1 },
    { rank: 'UR', pos: [-0.75, 0.17, 1.35], rot: [0.3, 0.4, 0.2], scale: 0.9 },
    { rank: 'SSR', pos: [0.15, 0.17, 1.6], rot: [0.25, 1.9, -0.25], scale: 0.9 },
    { rank: 'R', pos: [1.0, 0.17, 1.05], rot: [0.35, 0.8, 0.3], scale: 0.85 },
    { rank: 'N', pos: [-1.45, 0.15, 0.7], rot: [-0.3, 2.6, 0.4], scale: 0.8 },
    { rank: 'LR', pos: [-1.4, 1.5, 0.95], rot: [0.5, 0.6, -0.4], scale: 1.05 },
    { rank: 'SR', pos: [-1.1, 2.45, 0.35], rot: [0.4, 2.2, 0.5], scale: 0.8 },
    { rank: 'SSR', pos: [1.15, 2.3, 0.8], rot: [0.45, 1.2, -0.5], scale: 0.8 },
    { rank: 'SR', pos: [0.85, 0.95, 1.75], rot: [0.6, 0.3, 0.35], scale: 0.7 },
  ],
};

const SS = 2;
const FONT = '"Pretendard JP", sans-serif';

const loadImg = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

async function renderMachine() {
  const { width: W, height: H, machine: M } = OGP;
  const m = new Machine3D();
  await m.ready;
  m.setPack(PACKS.find((p) => p.key === M.pack) || PACKS[0]);
  m.renderer.setPixelRatio(1);
  m.renderer.setSize(W * SS, H * SS, false);
  const cam = m.camera;
  cam.aspect = W / H;
  const target = new THREE.Vector3(...M.target);
  cam.position.copy(target).add(new THREE.Vector3(...M.dir).normalize().multiplyScalar(M.distance));
  cam.lookAt(target);
  const shift = OGP.logoSide === 'left' ? -M.shiftX : M.shiftX;
  cam.setViewOffset(W, H, shift, 0, W, H);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  for (const c of OGP.capsules) {
    const cap = m.makeCapsule(c.rank);
    if (c.at) {
      const sx = OGP.logoSide === 'left' ? c.at[0] : W - c.at[0];
      const ray = new THREE.Vector3((sx / W) * 2 - 1, 1 - (c.at[1] / H) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
      cap.position.copy(cam.position).addScaledVector(ray, c.depth);
    } else {
      cap.position.set(...c.pos);
    }
    cap.rotation.set(...c.rot);
    cap.scale.setScalar(c.scale);
    m.root.add(cap);
  }
  m.root.updateMatrixWorld(true);
  const floor = new THREE.Vector3(0, 0, 0.1).project(cam);
  m.renderer.render(m.scene, cam);
  return { canvas: m.canvas, floor: { x: ((floor.x + 1) / 2) * W, y: ((1 - floor.y) / 2) * H } };
}

function background(g) {
  const { width: W, height: H } = OGP;
  g.fillStyle = OGP.bg;
  g.fillRect(0, 0, W, H);
  const spots = [
    [OGP.logoSide === 'left' ? W * 0.72 : W * 0.28, H * 0.45, W * 0.5, OGP.glow[0]],
    [OGP.logoSide === 'left' ? W * 0.1 : W * 0.9, H * 0.95, W * 0.45, OGP.glow[1]],
  ];
  for (const [x, y, r, c] of spots) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, c);
    gr.addColorStop(1, '#0000');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  g.fillStyle = '#ffffff0d';
  for (let y = 15; y < H; y += 30) for (let x = 15; x < W; x += 30) g.fillRect(x, y, 2, 2);
}

function text(g, logo) {
  const { width: W, logo: L } = OGP;
  const left = OGP.logoSide === 'left';
  const x0 = left ? L.x : W - L.x;
  g.textAlign = left ? 'left' : 'right';
  g.textBaseline = 'alphabetic';

  // 로고 + 이름 (이름 두 줄은 같은 너비로 맞춘다)
  const nameSize = L.size * 0.44;
  g.font = `900 ${nameSize}px ${FONT}`;
  const nameW = g.measureText(L.name).width;
  const lx = left ? x0 : x0 - nameW - L.size - 16;
  g.drawImage(logo, lx, L.y, L.size, L.size);
  const tx = lx + L.size + 16;
  g.textAlign = 'left';
  g.fillStyle = '#f1f1f1';
  g.fillText(L.name, tx, L.y + L.size * 0.5);
  const subChars = [...L.sub.replace(/\s/g, '')];
  g.font = `800 ${nameSize * 0.62}px ${FONT}`;
  g.fillStyle = '#ff4e6a';
  const cw = subChars.map((ch) => g.measureText(ch).width);
  const gap = (nameW - cw.reduce((a, b) => a + b, 0)) / Math.max(1, subChars.length - 1);
  let cx = tx;
  subChars.forEach((ch, i) => {
    g.fillText(ch, cx, L.y + L.size * 0.86);
    cx += cw[i] + gap;
  });

  // 캐치프레이즈
  g.textAlign = left ? 'left' : 'right';
  g.fillStyle = '#ffffff';
  g.font = `900 66px ${FONT}`;
  OGP.catchphrase.forEach((line, i) => g.fillText(line, x0, 272 + i * 82));

  // 알약 배지
  g.font = `800 30px ${FONT}`;
  const pw = g.measureText(OGP.pill).width + 64;
  const px = left ? x0 : x0 - pw;
  g.fillStyle = '#ff0033';
  g.beginPath();
  g.roundRect(px, 404, pw, 64, 32);
  g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.fillText(OGP.pill, px + pw / 2, 447);

  // 도메인
  g.textAlign = left ? 'left' : 'right';
  g.font = `700 28px ${FONT}`;
  g.fillStyle = '#ffffff8c';
  g.letterSpacing = '1px';
  g.fillText(OGP.domain, left ? x0 + 4 : x0 - 4, 532);
  g.letterSpacing = '0px';
}

async function main() {
  await Promise.all(['900', '800', '600'].map((w) => document.fonts.load(`${w} 40px "Pretendard JP"`)));
  const [logo, three] = await Promise.all([loadImg(logoUrl), renderMachine()]);
  const out = document.getElementById('ogp');
  const g = out.getContext('2d');
  background(g);
  const sh = g.createRadialGradient(three.floor.x, three.floor.y, 0, three.floor.x, three.floor.y, 260);
  sh.addColorStop(0, '#000000c0');
  sh.addColorStop(1, '#0000');
  g.save();
  g.translate(three.floor.x, three.floor.y);
  g.scale(1, 0.22);
  g.translate(-three.floor.x, -three.floor.y);
  g.fillStyle = sh;
  g.fillRect(0, 0, OGP.width, OGP.height * 6);
  g.restore();
  g.drawImage(three.canvas, 0, 0, OGP.width, OGP.height);
  text(g, logo);

  if (new URLSearchParams(location.search).has('save')) {
    const blob = await new Promise((r) => out.toBlob(r, 'image/jpeg', 0.9));
    await fetch('/__ogp/save', { method: 'POST', body: blob });
  }
  document.title = 'OGP ready';
}

main().catch((err) => {
  console.error('[ogp]', err);
  document.title = 'OGP error';
  if (new URLSearchParams(location.search).has('save')) fetch('/__ogp/save?error=1', { method: 'POST', body: String(err?.stack || err) });
});
