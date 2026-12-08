import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BASE = `${import.meta.env.BASE_URL}models/`;
const TAU = Math.PI * 2;

export const CAPSULE_COLOR = { N: '#8f9aa8', R: '#2f7cf6', SR: '#9b4dff', SSR: '#ffbf1f', UR: '#ff2343', LR: null };
const DECOR = ['N', 'N', 'R', 'R', 'R', 'SR', 'SR', 'SSR', 'UR', 'LR'];
export const CAP_R = 0.19;
const CLEAR_A = 0.46;
const KEY_A = 0.32;
const GATE_R = 0.207;

const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;
const MOBILE = mq('(pointer: coarse)') || Math.min(screen.width, screen.height) < 600;
/** 홈 화면 둥실 크기. 동작 줄이기 설정이면 멈추지 않고 작게만 움직인다 */
const IDLE_AMP = mq('(prefers-reduced-motion: reduce)') ? 0.35 : 1;
/** 프레임이 계속 밀리면 한 단계씩 해상도를 낮춘다 */
const DPR_STEPS = [1.5, 1.25, 1];

export const ease = {
  lin: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t * t * t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};

export function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const mix = (a, b, t) => a + (b - a) * t;

/** 랭크 색 캡슐 아래쪽(불투명) 텍스처: 텍스처 v 0.485~0.515 는 이음새 띠 */
function capsuleTexture(rank) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const hex = CAPSULE_COLOR[rank];
  if (hex) {
    g.fillStyle = hex;
  } else {
    const lg = g.createLinearGradient(0, 0, 128, 0);
    ['#ff6b8a', '#ffd166', '#5ce1b9', '#5aa9ff', '#b388ff', '#ff6b8a'].forEach((col, i, a) => lg.addColorStop(i / (a.length - 1), col));
    g.fillStyle = lg;
  }
  g.fillRect(0, 0, 128, 128);
  const shade = g.createLinearGradient(0, 62, 0, 128);
  shade.addColorStop(0, '#ffffff38');
  shade.addColorStop(1, '#00000026');
  g.fillStyle = shade;
  g.fillRect(0, 66, 128, 62);
  g.fillStyle = '#00000047';
  g.fillRect(0, 62, 128, 4);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 팩별 임시 포스터: 원본 Glass_BaseColor_1 의 포스터 자리에 그린다 */
function drawPoster(g, w, h, pack) {
  const bg = g.createLinearGradient(0, 0, w * 0.4, h);
  bg.addColorStop(0, pack.color);
  bg.addColorStop(1, '#111');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.save();
  g.globalAlpha = 0.16;
  g.fillStyle = '#fff';
  for (let y = -1; y < 9; y++) {
    for (let x = -1; x < 7; x++) {
      const cx = x * w * 0.18 + (y % 2) * w * 0.09;
      const cy = y * h * 0.12;
      g.beginPath();
      g.arc(cx, cy, w * 0.045, 0, TAU);
      g.fill();
    }
  }
  g.restore();
  const caps = ['#2f7cf6', '#ffbf1f', '#ff2343', '#9b4dff', '#c3c9d1'];
  caps.forEach((col, i) => {
    const r = w * (0.13 - i * 0.012);
    const cx = w * (0.22 + i * 0.15);
    const cy = h * (0.6 + (i % 2) * 0.09);
    g.fillStyle = col;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI);
    g.fill();
    g.fillStyle = '#ffffffcc';
    g.beginPath();
    g.arc(cx, cy, r, Math.PI, TAU);
    g.fill();
    g.fillStyle = '#0003';
    g.fillRect(cx - r, cy - r * 0.06, r * 2, r * 0.12);
  });
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let brand = w * 0.075;
  g.font = `900 ${Math.round(brand)}px "Pretendard JP", sans-serif`;
  const posterBrand = 'SPORTIFY CAPSULE GATCHA';
  while (g.measureText(posterBrand).width > w * 0.88 && brand > 12) {
    brand *= 0.94;
    g.font = `900 ${Math.round(brand)}px "Pretendard JP", sans-serif`;
  }
  g.fillText(posterBrand, w / 2, h * 0.1);
  let size = w * 0.2;
  g.font = `900 ${Math.round(size)}px "Pretendard JP", sans-serif`;
  while (g.measureText(pack.name).width > w * 0.86 && size > 20) {
    size *= 0.92;
    g.font = `900 ${Math.round(size)}px "Pretendard JP", sans-serif`;
  }
  g.shadowColor = '#0008';
  g.shadowBlur = w * 0.03;
  g.fillText(pack.name, w / 2, h * 0.3);
  g.shadowBlur = 0;
  g.font = `800 ${Math.round(w * 0.065)}px "Pretendard JP", sans-serif`;
  g.fillStyle = '#ffffffd9';
  g.fillText('캡슐 가챠', w / 2, h * 0.43);
  g.fillStyle = '#fff';
  g.fillRect(w * 0.12, h * 0.86, w * 0.76, h * 0.085);
  g.fillStyle = '#111';
  const tag = '최애를 뽑을때까지 가챠!';
  let tagSize = w * 0.06;
  g.font = `900 ${Math.round(tagSize)}px "Pretendard JP", sans-serif`;
  while (g.measureText(tag).width > w * 0.7 && tagSize > 10) {
    tagSize *= 0.94;
    g.font = `900 ${Math.round(tagSize)}px "Pretendard JP", sans-serif`;
  }
  g.fillText(tag, w / 2, h * 0.903);
}

export class Machine3D {
  constructor() {
    const canvas = document.createElement('canvas');
    canvas.className = 'g3d';
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: false, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
    this.target = new THREE.Vector3();
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9ab0, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, 5);
    this.scene.add(sun);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.veil = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x07070b, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.veil.renderOrder = 5;
    this.veil.visible = false;
    this.veilDist = 3;
    this.camera.add(this.veil);
    this.scene.add(this.camera);
    this.tweens = new Set();
    this.live = new Set();
    this.coins = new Set();
    this.idle = false;
    this.skipping = false;
    this.dimK = 0;
    this.visible = true;
    this.raf = 0;
    this.last = 0;
    this.frameGap = 0;
    this.w = 0;
    this.h = 0;
    this.capMats = {};
    this.posterTex = {};
    this.q = 0;
    this.perf = { prev: 0, n: 0, slow: 0 };
    this.tick = this.tick.bind(this);
    this.ready = this.load();
    this.ready.then(() => this.warmUp());
    document.addEventListener('visibilitychange', () => this.wake());
  }

  /** 뽑기 연출 중 셰이더 컴파일로 끊기지 않도록 연출용 재질을 미리 컴파일 */
  async warmUp() {
    const caps = [this.makeCapsule('SSR', true), this.makeCapsule('SSR', true)];
    caps[1].userData.dn.material.transparent = true;
    const p = this.camera.localToWorld(new THREE.Vector3(0, 0, -1.5));
    for (const c of caps) {
      c.position.copy(p);
      this.scene.add(c);
    }
    const coinWas = this.coin.visible;
    this.coin.visible = true;
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {}
    this.coin.visible = coinWas;
    // 재질을 dispose 하지 않고 쥐고 있어야 셰이더 프로그램이 캐시에 남는다 (뽑을 때마다 재컴파일 방지)
    for (const c of caps) this.scene.remove(c);
    this.warmCaps = caps;
  }

  async load() {
    const tl = new THREE.TextureLoader();
    const tex = async (name, srgb) => {
      const t = await tl.loadAsync(BASE + name);
      t.flipY = false;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(MOBILE ? 2 : 4, this.renderer.capabilities.getMaxAnisotropy());
      return t;
    };
    const gl = new GLTFLoader();
    const [gltf, poster, color, normal, orm, , coinGltf, keyGltf, coinColor, coinOrm] = await Promise.all([
      gl.loadAsync(`${BASE}gacha.glb`),
      fetch(`${BASE}poster.json`).then((r) => r.json()),
      tex(MOBILE ? 'machine-color-1k.webp' : 'machine-color.webp', true),
      tex('machine-normal.webp'),
      tex('machine-orm.webp'),
      document.fonts?.load('900 40px "Pretendard JP"').catch(() => {}),
      gl.loadAsync(`${BASE}coin.glb`),
      gl.loadAsync(`${BASE}keyring.glb`),
      tex('coin-color.webp', true),
      tex('coin-orm.webp'),
    ]);
    this.posterRect = poster;

    const body = new THREE.MeshStandardMaterial({
      map: color,
      normalMap: normal,
      roughnessMap: orm,
      metalnessMap: orm,
      roughness: 1,
      metalness: 1,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    this.glassCanvas = document.createElement('canvas');
    this.glassCanvas.width = this.glassCanvas.height = 1024;
    this.glassTex = new THREE.CanvasTexture(this.glassCanvas);
    this.glassTex.flipY = false;
    this.glassTex.colorSpace = THREE.SRGBColorSpace;
    this.glassTex.anisotropy = MOBILE ? 2 : 4;
    const glass = new THREE.MeshStandardMaterial({
      map: this.glassTex,
      transparent: true,
      roughness: 0.06,
      metalness: 0,
      envMapIntensity: 1.4,
      depthWrite: false,
    });
    this.clearMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: CLEAR_A,
      roughness: 0.05,
      metalness: 0,
      envMapIntensity: 1.6,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });

    const s = gltf.scene;
    const node = (n) => s.getObjectByName(n);
    const machine = node('Machine');
    this.handle = node('Handle');
    const gate = node('Gate');
    const up = node('pSphere_UP') || node('pSphere UP');
    const down = node('pSphere_Down') || node('pSphere Down');

    // 게이트 덮개는 투명 플라스틱 (원본 투명도 8% 는 거의 안 보여서 최소 40%)
    const flap = body.clone();
    flap.alphaTest = 0;
    flap.transparent = true;
    flap.depthWrite = false;
    flap.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a = max(diffuseColor.a, 0.4);');
    };
    machine.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.name === 'pCube21' ? glass : o.name === 'Gate' ? flap : body;
      if (o.name === 'pCube21') o.renderOrder = 2;
      if (o.name === 'Gate') o.renderOrder = 4;
    });

    // 게이트는 윗변을 경첩으로 연다
    this.gatePivot = new THREE.Group();
    this.gatePivot.position.copy(gate.position).add(new THREE.Vector3(0, GATE_R, 0));
    machine.add(this.gatePivot);
    this.gatePivot.add(gate);
    gate.position.set(0, -GATE_R, 0);
    this.gateCenter = machine.localToWorld(this.gatePivot.position.clone().add(new THREE.Vector3(0, -GATE_R, 0)));
    this.handleCenter = machine.localToWorld(this.handle.position.clone());
    const slot = node('pCylinder22');
    slot.geometry.computeBoundingBox();
    const sb = slot.geometry.boundingBox;
    this.slotFront = machine.localToWorld(slot.position.clone().add(new THREE.Vector3(0, (sb.min.y + sb.max.y) / 2, sb.max.z)));

    const coinMesh = coinGltf.scene.getObjectByProperty('isMesh', true);
    coinMesh.position.set(0, 0, 0);
    coinMesh.rotation.x = Math.PI / 2;
    coinMesh.material = new THREE.MeshStandardMaterial({
      map: coinColor,
      roughnessMap: coinOrm,
      metalnessMap: coinOrm,
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.8,
    });
    this.coin = new THREE.Group();
    this.coin.add(coinMesh);
    this.coin.visible = false;
    this.root.add(this.coin);
    const coinSize = new THREE.Box3().setFromObject(this.coin).getSize(new THREE.Vector3());
    this.coinD = Math.max(coinSize.x, coinSize.y, coinSize.z) || 0.08;

    const keyMesh = keyGltf.scene.getObjectByProperty('isMesh', true);
    this.tplKey = keyMesh.geometry;
    this.tplKey.translate(0, -0.017, 0);
    this.keyMat = new THREE.MeshStandardMaterial({
      color: 0xdfe8ff,
      transparent: true,
      opacity: KEY_A,
      roughness: 0.1,
      metalness: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });

    this.tplUp = up.geometry;
    this.tplDown = down.geometry;
    this.root.add(machine);
    this.machine = machine;
    machine.traverse((o) => {
      if (o === this.handle || o === this.gatePivot) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
    this.fillGlobe();
    this.root.updateMatrixWorld(true);
  }

  capMat(rank) {
    if (!this.capMats[rank]) {
      const lr = rank === 'LR';
      this.capMats[rank] = new THREE.MeshStandardMaterial({
        map: capsuleTexture(rank),
        roughness: rank === 'SSR' ? 0.22 : 0.32,
        metalness: rank === 'SSR' ? 0.45 : lr ? 0.2 : 0.04,
        emissive: lr ? 0x332244 : 0x000000,
        side: THREE.DoubleSide,
      });
    }
    return this.capMats[rank];
  }

  /**
   * 카메라 앞 dist 거리에 반투명 검은 막을 둬서 그 뒤(머신)를 가라앉힌다.
   * 막보다 앞에 있는 캡슐은 깊이 검사로 가려지지 않는다.
   */
  dim(k, dist = this.veilDist) {
    this.dimK = k;
    this.veilDist = dist;
    const v = this.veil;
    v.visible = k > 0.001;
    v.material.opacity = k * 0.82;
    const h = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 2 * dist * 1.4;
    v.position.set(0, 0, -dist);
    v.scale.set(h * Math.max(1, this.camera.aspect), h, 1);
    this.wake();
  }

  fade(to, dur, dist = this.veilDist) {
    const k0 = this.dimK;
    return this.tween(dur, (k) => this.dim(mix(k0, to, k), dist), ease.inOut);
  }

  makeCapsule(rank, own = false) {
    const g = new THREE.Group();
    const up = new THREE.Mesh(this.tplUp, own ? this.clearMat.clone() : this.clearMat);
    const dn = new THREE.Mesh(this.tplDown, own ? this.capMat(rank).clone() : this.capMat(rank));
    if (own) {
      up.renderOrder = 7;
      dn.renderOrder = 6;
      const key = new THREE.Mesh(this.tplKey, this.keyMat.clone());
      key.scale.setScalar(0.92);
      key.rotation.y = Math.random() * TAU;
      key.renderOrder = 6.5;
      g.userData = { up, dn, key, rank };
      g.add(dn, key, up);
      return g;
    }
    up.renderOrder = 1;
    g.add(dn, up);
    g.userData = { up, dn, rank };
    return g;
  }

  /** 머신 안 장식 캡슐: 랭크별 InstancedMesh 로 묶어 그리기 호출을 줄인다 */
  fillGlobe() {
    const s = 0.62;
    const r = CAP_R * s;
    const pts = [];
    let tries = 0;
    while (pts.length < 20 && tries++ < 4000) {
      // 유리 바닥(y≈1.28) 근처에 두면 아래 몸체 밖으로 삐져나온다
      const p = new THREE.Vector3(mix(-0.37, 0.37, Math.random()), mix(1.5, 1.98, Math.random() ** 1.6), mix(0.05, 0.55, Math.random()));
      if (pts.every((q) => q.distanceTo(p) > r * 1.95)) pts.push(p);
    }
    this.globe = pts.map((p, i) => ({
      p,
      r: new THREE.Euler(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU),
      rank: DECOR[Math.floor(Math.random() * DECOR.length)],
      ui: i,
    }));
    for (const it of this.globe) it.decor = it.rank;
    this.globeScale = s;
    const up = new THREE.InstancedMesh(this.tplUp, this.clearMat, pts.length);
    up.renderOrder = 1;
    up.frustumCulled = false;
    this.root.add(up);
    this.globeUp = up;
    this.globeDn = [];
    this.buildGlobeShells();
  }

  /** 머신 안 캡슐 아랫껍질을 지금 랭크대로 랭크별 InstancedMesh 로 다시 묶는다 */
  buildGlobeShells() {
    for (const m of this.globeDn) {
      this.root.remove(m);
      m.dispose();
    }
    const byRank = {};
    for (const it of this.globe) (byRank[it.rank] ||= []).push(it);
    this.globeDn = Object.entries(byRank).map(([rank, list]) => {
      const dn = new THREE.InstancedMesh(this.tplDown, this.capMat(rank), list.length);
      list.forEach((it, i) => Object.assign(it, { dn, di: i }));
      dn.frustumCulled = false;
      this.root.add(dn);
      return dn;
    });
    this.globeMeshes = [this.globeUp, ...this.globeDn];
    this.placeGlobe();
  }

  /** 머신 안 캡슐 색을 주어진 랭크들로 바꾼다 (모자라면 되풀이). 비우면 원래 장식 색으로 */
  setGlobeRanks(ranks) {
    if (!this.globe) return;
    const same = this.globe.every((it, i) => it.rank === (ranks?.length ? ranks[i % ranks.length] : it.decor));
    if (same) return;
    this.globe.forEach((it, i) => (it.rank = ranks?.length ? ranks[i % ranks.length] : it.decor));
    this.buildGlobeShells();
    this.wake();
  }

  placeGlobe() {
    const o = new THREE.Object3D();
    o.scale.setScalar(this.globeScale);
    for (const it of this.globe) {
      o.position.copy(it.p);
      o.rotation.copy(it.r);
      o.updateMatrix();
      it.dn.setMatrixAt(it.di, o.matrix);
      this.globeUp.setMatrixAt(it.ui, o.matrix);
    }
    for (const m of this.globeMeshes) m.instanceMatrix.needsUpdate = true;
  }

  setPack(pack) {
    if (!this.glassCanvas || this.posterKey === pack.key) return;
    this.posterKey = pack.key;
    const g = this.glassCanvas.getContext('2d');
    const W = this.glassCanvas.width;
    g.clearRect(0, 0, W, W);
    g.fillStyle = 'rgba(235,245,255,0.1)';
    g.fillRect(0, 0, W, W);
    const { x, y, w, h } = this.posterRect;
    g.save();
    g.translate(x * W, y * W);
    drawPoster(g, w * W, h * W, pack);
    g.restore();
    this.glassTex.needsUpdate = true;
    this.wake();
  }

  /** 캔버스를 다른 컨테이너로 옮긴다 (홈 ↔ 오버레이). WebGL 컨텍스트는 하나만 쓴다. */
  mount(el) {
    if (this.canvas.parentNode !== el) el.appendChild(this.canvas);
    this.ro ||= new ResizeObserver(() => this.resize());
    this.ro.disconnect();
    this.ro.observe(el);
    this.resize();
  }

  resize() {
    const p = this.canvas.parentNode;
    if (!p) return;
    const w = p.clientWidth;
    const h = p.clientHeight;
    if (!w || !h) return;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.renderer.setPixelRatio(Math.min(DPR_STEPS[this.q], devicePixelRatio || 1));
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (this.idle && this.machine) this.setPose(this.pose('home'));
    }
    this.wake();
  }

  /** 정해진 영역(size m)이 화면에 들어오도록 하는 카메라 거리 */
  fit(size) {
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 2;
    return size / (t * Math.min(1, this.camera.aspect));
  }

  pose(name) {
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    const at = (target, dir, size) => ({ target, pos: target.clone().add(dir.normalize().multiplyScalar(this.fit(size))) });
    switch (name) {
      case 'home': {
        // 비스듬한 머신(가로 약 1.7, 세로 약 2.9 + 둥실 여유)이 가로·세로 모두 들어오는 거리
        const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 2;
        const d = Math.max(1.95 / (t * this.camera.aspect), 3.5 / t);
        const target = v(0, 1.3, 0.05);
        return { target, pos: target.clone().add(v(0.62, 0.24, 1).normalize().multiplyScalar(d)) };
      }
      case 'coin':
        return at(this.slotFront.clone().add(v(-0.04, -0.02, 0.1)), v(0.55, 0.2, 1), 0.62);
      case 'handle':
        return at(this.handleCenter.clone().add(v(0, 0, 0.05)), v(0.42, 0.2, 1), 0.85);
      case 'gate':
        return at(this.gateCenter.clone().add(v(0.05, 0.05, 0.15)), v(0.25, 0.35, 1), 1.05);
      case 'front':
        return at(v(0, 1.05, 0.4), v(0.3, 0.18, 1), 2.2);
      default:
        return at(v(0, 1.3, 0), v(0, 0, 1), 3);
    }
  }

  setPose(p) {
    this.camera.position.copy(p.pos);
    this.target.copy(p.target);
    this.camera.lookAt(this.target);
    this.wake();
  }

  fly(name, dur, e = ease.inOut) {
    const to = this.pose(name);
    const p0 = this.camera.position.clone();
    const t0 = this.target.clone();
    return this.tween(dur, (k) => {
      this.camera.position.lerpVectors(p0, to.pos, k);
      this.target.lerpVectors(t0, to.target, k);
      this.camera.lookAt(this.target);
    }, e);
  }

  tween(dur, fn, e = ease.inOut) {
    return new Promise((resolve) => {
      const tw = { t0: performance.now(), dur: Math.max(1, dur), fn, e, resolve };
      if (this.skipping) {
        fn(1);
        resolve();
        return;
      }
      fn(0);
      this.tweens.add(tw);
      this.wake();
    });
  }

  /** 진행 중인 모든 움직임을 끝 상태로 */
  finishAll() {
    this.rushGen = (this.rushGen || 0) + 1;
    for (const tw of [...this.tweens]) {
      tw.fn(1);
      this.tweens.delete(tw);
      tw.resolve();
    }
    this.wake();
  }

  /** 손잡이 turns 바퀴. 90°마다 onNotch */
  spinHandle(dur, turns = 1, onNotch, e = ease.inOut) {
    const z0 = this.handle.rotation.z;
    let notch = 0;
    return this.tween(dur, (k) => {
      this.handle.rotation.z = z0 - k * TAU * turns;
      const n = Math.floor(k * turns * 4 + 1e-6);
      while (notch < n) onNotch?.(notch++);
    }, e).then(() => {
      this.handle.rotation.z = 0;
    });
  }

  /**
   * 동전 투입: 앞면을 보이며 투입구 앞으로 다가와 멈추고(감속) → 제자리에서 천천히 세로로 서고
   * → 투입구로 미끄러져 들어간다. 단계마다 한 가지 움직임만 해서 튀지 않게 한다.
   */
  async insertCoin(dur, onIn) {
    const c = this.coin;
    const s = this.slotFront;
    const p0 = s.clone().add(new THREE.Vector3(0.1, 0.22, 0.42));
    const p1 = s.clone().add(new THREE.Vector3(0, 0.01, 0.1));
    const p2 = s.clone().add(new THREE.Vector3(0, 0, 0.035));
    const p3 = s.clone().add(new THREE.Vector3(0, 0, -0.14));
    const face = Math.PI / 2;
    c.visible = true;
    c.position.copy(p0);
    c.rotation.set(0, face, 0);
    await this.tween(dur * 0.45, (k) => c.position.lerpVectors(p0, p1, k), ease.out);
    await this.tween(dur * 0.3, (k) => {
      c.position.lerpVectors(p1, p2, k);
      c.rotation.y = face * (1 - k);
    }, ease.inOut);
    onIn?.();
    await this.tween(dur * 0.25, (k) => c.position.lerpVectors(p2, p3, k), (t) => t * t);
    c.visible = false;
    this.wake();
  }

  /**
   * 동전 n개를 gap 간격으로 연달아 넣는다. 투입구 정면 축을 따라 세운 채로 한 줄로 날아와 그대로 꽂힌다.
   * 간격이 동전 지름보다 좁아지지 않도록 속도를 맞춘다 (등속이라 줄 간격이 끝까지 유지된다).
   */
  async insertCoins(n, dur, gap, onIn) {
    const s = this.slotFront;
    const p2 = s.clone().add(new THREE.Vector3(0, 0, 0.035));
    const p3 = s.clone().add(new THREE.Vector3(0, 0, -0.14));
    // 화면 밖에서 들어오도록, 투입구 축을 따라 경로 시작점을 화면 밖까지 늘린다
    const dir = new THREE.Vector3(0, 0, 1);
    this.camera.updateMatrixWorld();
    const at = (t) => p2.clone().addScaledVector(dir, t);
    let t = 0.3;
    for (; t <= 2.5; t += 0.05) {
      const v = at(t).project(this.camera);
      if (v.z >= 1) {
        t -= 0.05;
        break;
      }
      if (Math.abs(v.x) > 1.3 || Math.abs(v.y) > 1.3) break;
    }
    const p0 = at(t);
    const len = p0.distanceTo(p2);
    const ta = Math.min(dur * 0.75, (len * gap) / (this.coinD * 1.35));
    const ts = Math.max(40, (ta * p2.distanceTo(p3)) / len);
    const runs = [];
    // 탭(finishAll)이 들어오면 남은 동전은 더 띄우지 않는다
    const gen = this.rushGen;
    for (let i = 0; i < n && this.rushGen === gen; i++) {
      const c = this.coin.clone();
      c.visible = true;
      c.position.copy(p0);
      c.rotation.set(0, 0, 0);
      this.root.add(c);
      this.coins.add(c);
      runs.push(
        this.tween(ta, (k) => c.position.lerpVectors(p0, p2, k), ease.lin)
          .then(() => {
            onIn?.(i);
            return this.tween(ts, (k) => c.position.lerpVectors(p2, p3, k), ease.lin);
          })
          .then(() => {
            this.root.remove(c);
            this.coins.delete(c);
          }),
      );
      if (i < n - 1) await this.tween(gap, () => {}, ease.lin);
    }
    await Promise.all(runs);
    this.wake();
  }

  gate(open, dur) {
    const a0 = this.gatePivot.rotation.x;
    const a1 = open ? -1.75 : 0;
    return this.tween(dur, (k) => {
      this.gatePivot.rotation.x = mix(a0, a1, k);
    }, open ? ease.back : ease.inOut);
  }

  /** 게이트 안쪽에서 캡슐을 만든다 */
  spawn(rank) {
    const c = this.makeCapsule(rank, true);
    c.scale.setScalar(0.92);
    c.position.copy(this.gateCenter).add(new THREE.Vector3(0, 0, -0.08));
    c.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    this.root.add(c);
    this.live.add(c);
    return c;
  }

  /** 카메라 앞 dist 지점 (화면 비율 offX/offY 만큼 이동) */
  ahead(size, offX = 0, offY = 0) {
    const cam = this.camera;
    const d = this.fit(size);
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * d;
    const halfW = halfH * cam.aspect;
    const p = new THREE.Vector3(offX * halfW, offY * halfH, -d);
    return cam.localToWorld(p);
  }

  moveTo(obj, to, dur, e = ease.out, spin = 0) {
    const p0 = obj.position.clone();
    const r0 = obj.rotation.clone();
    return this.tween(dur, (k) => {
      obj.position.lerpVectors(p0, to, k);
      if (spin) {
        obj.rotation.x = r0.x + spin * k;
        obj.rotation.y = r0.y + spin * 0.6 * k;
      }
    }, e);
  }

  /** 게이트에서 굴러 나오기 */
  rollOut(c, dur) {
    const out = this.gateCenter.clone().add(new THREE.Vector3(0.02, -0.05, 0.42));
    return this.moveTo(c, out, dur, ease.out, 2.4);
  }

  /** 오르락내리락 흔들림 (열기 직전 예고) */
  jiggle(c, dur, amp) {
    const r0 = c.rotation.clone();
    return this.tween(dur, (k) => {
      const a = Math.sin(k * Math.PI) * amp;
      c.rotation.z = r0.z + Math.sin(k * 40) * 0.25 * a;
      c.rotation.x = r0.x + Math.cos(k * 33) * 0.15 * a;
    }, ease.lin);
  }

  /** 캡슐이 양쪽으로 쏙 갈라진다 */
  split(c, dur) {
    const { up, dn } = c.userData;
    const r0 = c.rotation.clone();
    const s0 = c.scale.x;
    return this.tween(dur, (k) => {
      c.rotation.set(mix(r0.x, 0, Math.min(1, k * 3)), mix(r0.y, 0, Math.min(1, k * 3)), mix(r0.z, Math.PI / 2, Math.min(1, k * 3)));
      const o = ease.out(Math.max(0, (k - 0.25) / 0.75));
      up.position.y = o * 0.55;
      dn.position.y = -o * 0.55;
      up.rotation.z = -o * 0.5;
      dn.rotation.z = o * 0.5;
      c.scale.setScalar(s0 * (1 + o * 0.12));
      up.material.opacity = CLEAR_A * (1 - o);
      dn.material.opacity = 1 - o;
      if (c.userData.key) c.userData.key.material.opacity = KEY_A * Math.max(0, 1 - o * 2);
      dn.material.transparent = o > 0;
    }, ease.lin);
  }

  removeLive() {
    for (const c of this.live) {
      this.root.remove(c);
      c.userData.up.material.dispose();
      c.userData.dn.material.dispose();
      c.userData.key?.material.dispose();
    }
    this.live.clear();
    for (const c of this.coins) this.root.remove(c);
    this.coins.clear();
    if (this.coin) this.coin.visible = false;
    this.wake();
  }

  project(obj) {
    const v = new THREE.Vector3();
    obj.getWorldPosition(v);
    return this.projectPoint(v);
  }

  /** 월드 좌표 점의 화면 위치(px) */
  projectPoint(p) {
    const v = p.clone().project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** 캡슐의 화면 중심과 반지름(px) */
  screenCircle(c) {
    const p = new THREE.Vector3();
    c.getWorldPosition(p);
    const d = p.distanceTo(this.camera.position);
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * d;
    return { ...this.project(c), r: ((CAP_R * c.scale.x) / halfH) * (this.canvas.clientHeight / 2) };
  }

  /** 홈 화면: 비스듬히 둥실둥실, 30fps */
  setIdle(on) {
    this.idle = on;
    if (on) {
      this.setPose(this.pose('home'));
      this.root.position.set(0, 0, 0);
    } else {
      this.root.position.y = 0;
      this.root.rotation.y = 0;
    }
    this.wake();
  }

  setVisible(on) {
    this.visible = on;
    this.wake();
  }

  wake() {
    if (this.raf || !this.canvas.parentNode || document.hidden || !this.visible) return;
    this.last = performance.now();
    this.perf.prev = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  /** 연속 프레임 간격을 재서 절반 넘게 30ms 를 넘기면 해상도를 한 단계 낮춘다 */
  measure(now) {
    const pf = this.perf;
    if (pf.prev) {
      pf.n++;
      if (now - pf.prev > 30) pf.slow++;
      if (pf.n >= 60) {
        if (pf.slow > 30 && this.q < DPR_STEPS.length - 1) {
          this.q++;
          this.w = 0;
          this.resize();
        }
        pf.n = pf.slow = 0;
      }
    }
    pf.prev = now;
  }

  tick(now) {
    this.raf = 0;
    if (!this.visible || document.hidden || !this.canvas.parentNode) return;
    this.measure(now);
    if (this.idle && !this.tweens.size && now - this.last < 30) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    this.last = now;
    const t = now / 1000;
    for (const tw of [...this.tweens]) {
      const k = Math.min(1, (now - tw.t0) / tw.dur);
      tw.fn(tw.e(k));
      if (k >= 1) {
        this.tweens.delete(tw);
        tw.resolve();
      }
    }
    if (this.idle) {
      this.root.position.y = Math.sin(t * 1.6) * 0.06 * IDLE_AMP;
      this.root.rotation.y = Math.sin(t * 0.7) * 0.12 * IDLE_AMP;
      this.root.rotation.z = Math.sin(t * 1.1) * 0.015 * IDLE_AMP;
    }
    this.renderer.render(this.scene, this.camera);
    // 트윈이 dim/setPose 로 wake() 를 불러 이미 예약됐으면 또 예약하지 않는다 (루프가 갈라져 프레임마다 두 배로 불어남)
    if (this.raf) return;
    if (this.idle || this.tweens.size) this.raf = requestAnimationFrame(this.tick);
  }
}
