"""3D Model/ 원본(4096px PNG)을 웹용 텍스처로 줄여 public/models/ 에 쓴다.

python scripts/make-textures.py
"""
import json
import shutil
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / '3D Model' / 'GachaMachineTexture'
OUT = ROOT / 'public' / 'models'
OUT.mkdir(parents=True, exist_ok=True)


def load(name, mode):
    return Image.open(SRC / f'GachaMachine_Low__{name}.png').convert(mode)


def save(im, name, size, **kw):
    im = im.resize((size, size), Image.LANCZOS)
    im.save(OUT / name, 'WEBP', **kw)
    print(name, f'{(OUT / name).stat().st_size / 1024:.0f}KB')


color = load('GachaMachine_BaseColor', 'RGB')
alpha = load('GachaMachine_Opacity', 'L')
color.putalpha(alpha)
save(color, 'machine-color.webp', 2048, quality=86, method=6)
save(color, 'machine-color-1k.webp', 1024, quality=88, method=6)

save(load('GachaMachine_Normal', 'RGB'), 'machine-normal.webp', 1024, quality=90, method=6)

rough = load('GachaMachine_Roughness', 'L').resize((1024, 1024), Image.LANCZOS)
metal = load('GachaMachine_Metallic', 'L').resize((1024, 1024), Image.LANCZOS)
white = Image.new('L', (1024, 1024), 255)
save(Image.merge('RGB', (white, rough, metal)), 'machine-orm.webp', 1024, quality=90, method=6)

# 유리 포스터 자리 (UV 0~1, 위쪽이 v=0)
op = load('Glass_Opacity', 'L')
box = op.point(lambda v: 255 if v > 128 else 0).getbbox()
w, h = op.size
poster = {'x': box[0] / w, 'y': box[1] / h, 'w': (box[2] - box[0]) / w, 'h': (box[3] - box[1]) / h}
(OUT / 'poster.json').write_text(json.dumps(poster))
print('poster', poster)

# 동전: 사진 텍스처라 흰 배경만 비금속, 동전 면은 금속. 어두운 음각일수록 거칠게.
# 원본 사진은 어두운 청회색이라 금속으로 쓰면 검게 보인다 → 회색으로 바꿔 은색 밝기로 늘린다
coin = Image.open(SRC / 'Coin_Color.png').convert('RGB').resize((512, 512), Image.LANCZOS)
lum = coin.convert('L')
metal = lum.point(lambda v: 0 if v > 235 else 255)
silver = ImageOps.autocontrast(lum, cutoff=1, mask=metal).point(lambda v: int(120 + v * 0.53))
silver = Image.composite(Image.merge('RGB', (silver, silver, silver.point(lambda v: min(255, v + 6)))), coin, metal)
silver.save(OUT / 'coin-color.webp', 'WEBP', quality=88, method=6)
rough = lum.point(lambda v: int(255 * (0.22 + (1 - v / 255) * 0.38)))
Image.merge('RGB', (Image.new('L', (512, 512), 255), rough, metal)).save(OUT / 'coin-orm.webp', 'WEBP', quality=90, method=6)
print('coin textures')

# 로고: 투명 여백을 잘라 헤더용(2x)·파비콘·홈 화면 아이콘으로
logo = Image.open(ROOT / 'Logo' / 'Youtuber Capsule Gatcha.png').convert('RGBA')
logo = logo.crop(logo.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
side = max(logo.size)
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sq.paste(logo, ((side - logo.width) // 2, (side - logo.height) // 2))
sq.resize((128, 128), Image.LANCZOS).save(ROOT / 'public' / 'logo.webp', 'WEBP', quality=90, method=6)
sq.resize((64, 64), Image.LANCZOS).save(ROOT / 'public' / 'favicon.png', optimize=True)
touch = Image.new('RGBA', (180, 180), (15, 15, 15, 255))
touch.alpha_composite(sq.resize((150, 150), Image.LANCZOS), (15, 15))
touch.convert('RGB').save(ROOT / 'public' / 'apple-touch-icon.png', optimize=True)
print('logo', sq.size)

for src, dst in (('GatchaMachine.glb', 'gacha.glb'), ('Coin.glb', 'coin.glb'), ('Keyring.glb', 'keyring.glb')):
    shutil.copy(ROOT / '3D Model' / src, OUT / dst)
    print(dst, f'{(OUT / dst).stat().st_size / 1024:.0f}KB')
