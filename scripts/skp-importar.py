"""
Importa um .skp no Blender (addon SketchUp Importer, RedHaloStudio) e mostra tamanho, triângulos e materiais;
grava um .blend para o scripts/skp-para-glb.py.
Blender portátil em %LOCALAPPDATA%/Programs/blender-5.3.0-windows-x64; o addon em %LOCALAPPDATA%/Programs/blender-scripts.
Uso (Git Bash): BLENDER_USER_SCRIPTS="$LOCALAPPDATA/Programs/blender-scripts" blender.exe -b --python scripts/skp-importar.py -- x peca.skp peca.blend
Depois: blender.exe -b peca.blend --python scripts/skp-para-glb.py -- peca.glb <alvo_tris> [xmax|-] [NomeDaParte]
"""
import bpy, sys, mathutils

argv = sys.argv[sys.argv.index('--') + 1:]
import os
addon_dir, skp, blend_out = [os.path.normpath(a) for a in argv]
bpy.ops.wm.read_factory_settings(use_empty=True)
import addon_utils
print('ADDON', addon_utils.enable('sketchup_importer', default_set=True, handle_error=None))
r = bpy.ops.import_scene.skp(filepath=skp, import_camera=False, scenes_as_camera=False, max_instance=100000000)
print('IMPORT', r)
bpy.ops.object.select_all(action='SELECT')
try:
    bpy.ops.object.duplicates_make_real()
except Exception as e:
    print('dup', e)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
dg = bpy.context.evaluated_depsgraph_get()
tris = 0
mn = mathutils.Vector((1e9,) * 3)
mx = -mn
for o in meshes:
    ev = o.evaluated_get(dg)
    m = ev.to_mesh()
    m.calc_loop_triangles()
    tris += len(m.loop_triangles)
    for v in m.vertices:
        w = o.matrix_world @ v.co
        mn = mathutils.Vector(map(min, mn, w))
        mx = mathutils.Vector(map(max, mx, w))
    ev.to_mesh_clear()
print('OBJS', len(bpy.context.scene.objects), 'MESHES', len(meshes), 'TRIS', tris)
print('BBOX', tuple(round(a, 3) for a in mn), tuple(round(a, 3) for a in mx), 'SIZE', tuple(round(a, 3) for a in (mx - mn)))
for m in bpy.data.materials:
    img = None
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                img = (n.image.name, tuple(n.image.size))
    print('MAT', repr(m.name), tuple(round(c, 2) for c in m.diffuse_color), img, m.users)
bpy.ops.wm.save_as_mainfile(filepath=blend_out)
