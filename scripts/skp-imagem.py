"""Grava a imagem de textura de um .blend em JPEG, reduzida para no máximo `lado` px."""
import bpy, sys, os

argv = sys.argv[sys.argv.index('--') + 1:]
saida, lado = os.path.normpath(argv[0]), int(argv[1])
img = max((i for i in bpy.data.images if i.size[0] > 0), key=lambda i: i.size[0] * i.size[1])
print('IMG', img.name, tuple(img.size))
k = min(1, lado / max(img.size))
img.scale(int(img.size[0] * k), int(img.size[1] * k))
# Sem passar pela transformação de cor da renderização (ela escurecia a imagem).
img.filepath_raw = saida
img.file_format = 'JPEG'
img.save(quality=85)
print('OK', saida, os.path.getsize(saida))
