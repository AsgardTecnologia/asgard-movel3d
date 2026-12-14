"""Deixa metálico (inox/prata) o material cujo nome contém `trecho`, e grava o .blend."""
import bpy, sys

argv = sys.argv[sys.argv.index('--') + 1:]
trecho, cor, rug = argv[0], float(argv[1]), float(argv[2])
for m in bpy.data.materials:
    if trecho.lower() in m.name.lower() and m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                n.inputs['Base Color'].default_value = (cor, cor, cor * 1.02, 1)
                n.inputs['Metallic'].default_value = 0.85
                n.inputs['Roughness'].default_value = rug
                print('METAL', m.name)
bpy.ops.wm.save_mainfile()
