import { RANK_COLOR } from './fx.js';

const W = 720;
const H = 1000;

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

function round(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** 뽑은 키링을 세로 공유 이미지로 그린다. 썸네일을 못 읽으면 이름 첫 글자로 대신한다. */
async function drawKeyring(ch) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const col = RANK_COLOR[ch.rank] || '#888';

  g.fillStyle = '#0f0f0f';
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H * 0.45, W * 0.75);
  glow.addColorStop(0, `${col}55`);
  glow.addColorStop(1, '#0f0f0f00');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  const cw = 460;
  const chh = 640;
  const cx = (W - cw) / 2;
  const cy = 190;

  // 고리
  g.lineWidth = 14;
  g.strokeStyle = '#cfd3d8';
  g.beginPath();
  g.arc(W / 2, cy - 62, 42, 0, Math.PI * 2);
  g.stroke();
  round(g, W / 2 - 46, cy - 40, 92, 66, 20);
  g.fillStyle = '#ffffff30';
  g.fill();

  // 아크릴 판 + 두께
  round(g, cx - 18, cy - 14, cw + 36, chh + 36, 44);
  g.fillStyle = '#ffffff22';
  g.fill();
  g.strokeStyle = '#ffffff55';
  g.lineWidth = 3;
  g.stroke();

  round(g, cx, cy, cw, chh, 30);
  g.save();
  g.clip();
  const bg = g.createLinearGradient(cx, cy, cx + cw, cy + chh);
  bg.addColorStop(0, col);
  bg.addColorStop(1, '#16161a');
  g.fillStyle = bg;
  g.fillRect(cx, cy, cw, chh);

  const img = ch._icon ? await loadImg(ch._icon) : null;
  const ax = cx + 30;
  const ay = cy + 30;
  const as = cw - 60;
  round(g, ax, ay, as, as, 20);
  g.save();
  g.clip();
  g.fillStyle = '#222';
  g.fillRect(ax, ay, as, as);
  if (img) {
    g.drawImage(img, ax, ay, as, as);
  } else {
    g.fillStyle = '#fff';
    g.font = '900 160px "Pretendard JP", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText([...ch.name][0] || '?', ax + as / 2, ay + as / 2);
  }
  g.restore();

  g.fillStyle = '#fff';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  let size = 44;
  g.font = `800 ${size}px "Pretendard JP", sans-serif`;
  while (g.measureText(ch.name).width > cw - 60 && size > 22) {
    size -= 2;
    g.font = `800 ${size}px "Pretendard JP", sans-serif`;
  }
  g.fillText(ch.name, cx + 30, ay + as + 62);
  g.font = '600 26px "Pretendard JP", sans-serif';
  g.fillStyle = '#ffffffcc';
  g.fillText(`구독자 ${ch._subsText} · ${ch._packName}`, cx + 30, ay + as + 104);
  g.restore();

  // 랭크 배지
  round(g, cx + cw - 150, cy + 44, 106, 50, 14);
  g.fillStyle = col;
  g.fill();
  g.fillStyle = '#fff';
  g.font = '900 30px "Pretendard JP", sans-serif';
  g.textAlign = 'center';
  g.fillText(ch.rank, cx + cw - 97, cy + 80);

  g.font = '800 34px "Pretendard JP", sans-serif';
  g.fillStyle = '#fff';
  const brand = 'Youtuber 캡슐 가챠';
  const logo = await loadImg(`${import.meta.env.BASE_URL}logo.webp`);
  const tw = g.measureText(brand).width;
  const ls = 56;
  const bx = W / 2 + (logo ? (ls + 12) / 2 : 0);
  if (logo) g.drawImage(logo, bx - tw / 2 - ls - 12, H - 70 - ls / 2 - 12, ls, ls);
  g.fillText(brand, bx, H - 70);

  try {
    return await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  } catch {
    return null;
  }
}

/**
 * 키링 공유. 모바일은 이미지 첨부 공유 시트, 안 되면 링크 공유, 그것도 없으면 클립보드 복사.
 * 반환: 'shared' | 'copied' | 'cancel' | 'fail'
 */
export async function shareKeyring(ch) {
  const url = location.origin + location.pathname;
  const text = `[${ch.rank}] ${ch.name} 키링 뽑았다! 최애를 뽑을때까지 가자!`;
  try {
    if (navigator.share) {
      const blob = await drawKeyring(ch);
      const file = blob && new File([blob], `keyring-${ch.rank}.png`, { type: 'image/png' });
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text}\n${url}` });
      } else {
        await navigator.share({ title: 'Youtuber 캡슐 가챠', text, url });
      }
      return 'shared';
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch (err) {
    return err?.name === 'AbortError' ? 'cancel' : 'fail';
  }
}
