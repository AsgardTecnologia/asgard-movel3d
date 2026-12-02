"""Depois do `vite build --mode bellver`: deixa os revestimentos fotografados leves para o celular.

Cor em 1024 px, relevo e rugosidade em 512 px, JPEG progressivo. 19,8 MB -> ~3,3 MB: o 3D abre
rápido no 4G. Só mexe em dist-bellver/ (os originais de public/texturas ficam como estão).
"""
import glob
import os
from PIL import Image

antes = depois = 0
for f in glob.glob('dist-bellver/texturas/*/*.jpg'):
    antes += os.path.getsize(f)
    im = Image.open(f)
    im.load()
    cor = os.path.basename(f) == 'cor.jpg'
    lado = 1024 if cor else 512
    if im.width > lado:
        im = im.resize((lado, lado), Image.LANCZOS)
    im.convert('RGB').save(f, quality=80 if cor else 85, optimize=True, progressive=True)
    depois += os.path.getsize(f)
print(f'texturas: {antes // 1024} KB -> {depois // 1024} KB')

# Paisagem das janelas e do céu (equiretangular): 2048 × 1024 basta no celular.
p = 'dist-bellver/ambiente/paisagem.jpg'
a = os.path.getsize(p)
im = Image.open(p)
im.load()
if im.width > 2048:
    im = im.resize((2048, 1024), Image.LANCZOS)
im.convert('RGB').save(p, quality=78, optimize=True, progressive=True)
print(f'paisagem: {a // 1024} KB -> {os.path.getsize(p) // 1024} KB')
# O HDR de interior não é usado pelo Bellver (a luz de dentro é gerada em código).
if os.path.exists('dist-bellver/ambiente/interior.hdr'):
    os.remove('dist-bellver/ambiente/interior.hdr')
