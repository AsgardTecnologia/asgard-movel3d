"""
Converte um .blend (importado do .skp) num .glb leve para o Bellver:
- apaga o que não é a peça (amostras de acabamento etc.: objetos fora da caixa pedida);
- torna tudo real, aplica transformações e junta numa malha só;
- troca o 'DefaultMaterial' (faces sem pintura no SketchUp) pelo material principal da peça;
- reduz os triângulos até o alvo e as texturas até 512 px;
- centra em x/y, base em z = 0 (frente do SketchUp, -Y, vira +z no glTF).
Uso: blender -b arq.blend --python converter.py -- saida.glb alvo_tris [xmax]
"""
import bpy, bmesh, sys, os, mathutils

argv = sys.argv[sys.argv.index('--') + 1:]
saida = os.path.normpath(argv[0])
alvo = int(argv[1])
xmax = float(argv[2]) if len(argv) > 2 and argv[2] != '-' else None
# Peça de um material só, pintada no app com um revestimento do decorado: malha com esse nome, sem material.
parte = argv[3] if len(argv) > 3 else None

ctx = bpy.context
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.duplicates_make_real()
for o in list(ctx.scene.objects):
    if o.type != 'MESH':
        continue
    o.data = o.data.copy()  # single user
# Apaga o que estiver fora da peça (amostras de acabamento ao lado).
if xmax is not None:
    for o in list(ctx.scene.objects):
        if o.type == 'MESH':
            xs = [(o.matrix_world @ v.co).x for v in o.data.vertices]
            if xs and min(xs) > xmax:
                bpy.data.objects.remove(o)
# Aplica transformações sem perder a posição: tira os pais primeiro.
malhas = [o for o in ctx.scene.objects if o.type == 'MESH']
for o in malhas:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
for o in list(ctx.scene.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT')
ctx.view_layer.objects.active = malhas[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
ob = ctx.view_layer.objects.active

# DefaultMaterial -> material com mais área (que não seja ele).
area = {}
for p in ob.data.polygons:
    mat = ob.material_slots[p.material_index].material
    area[mat.name if mat else None] = area.get(mat.name if mat else None, 0) + p.area
principal = max((k for k in area if k and k != 'DefaultMaterial'), key=lambda k: area[k], default=None)
print('AREA', {k: round(v, 4) for k, v in area.items()}, 'principal', principal)
if principal:
    idx_pr = [i for i, s in enumerate(ob.material_slots) if s.material and s.material.name == principal][0]
    for p in ob.data.polygons:
        mat = ob.material_slots[p.material_index].material
        if mat is None or mat.name == 'DefaultMaterial':
            p.material_index = idx_pr

# Limpa vértices duplicados (o SketchUp separa as faces) e reduz.
bm = bmesh.new()
bm.from_mesh(ob.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001)
bm.to_mesh(ob.data)
bm.free()
tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
print('TRIS antes', tris)
if tris > alvo:
    # 1º junta as faces planas (não deforma nada); 2º colapsa o que ainda passar do alvo, sem
    # mexer nas costuras de UV e de material (logos, botões).
    mod = ob.modifiers.new('plano', 'DECIMATE')
    mod.decimate_type = 'DISSOLVE'
    mod.angle_limit = 0.035
    mod.delimit = {'MATERIAL', 'UV', 'SEAM', 'SHARP'}
    bpy.ops.object.modifier_apply(modifier='plano')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.quads_convert_to_tris()
    bpy.ops.object.mode_set(mode='OBJECT')
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print('TRIS plano', tris)
if tris > alvo:
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.ratio = alvo / tris
    mod.use_collapse_triangulate = True
    mod.use_symmetry = False
    bpy.ops.object.modifier_apply(modifier='dec')
ob.data.shade_smooth_by_angle(angle=0.6) if hasattr(ob.data, 'shade_smooth_by_angle') else None
try:
    bpy.ops.object.shade_auto_smooth(angle=0.6)
except Exception as e:
    print('smooth', e)
tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
print('TRIS depois', tris)

# Centro em x/y, base em z = 0.
pts = [v.co for v in ob.data.vertices]
mn = mathutils.Vector(map(min, *pts))
mx = mathutils.Vector(map(max, *pts))
desloc = mathutils.Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
for v in ob.data.vertices:
    v.co -= desloc
print('TAM', tuple(round(a, 3) for a in (mx - mn)))

# Texturas até 512 px; materiais sem uso fora.
for img in bpy.data.images:
    if img.size[0] > 512 or img.size[1] > 512:
        k = 512 / max(img.size)
        img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))
usados = {s.material.name for s in ob.material_slots if s.material}
for i in reversed(range(len(ob.material_slots))):
    if ob.material_slots[i].material is None or not any(p.material_index == i for p in ob.data.polygons):
        ob.active_material_index = i
        bpy.ops.object.material_slot_remove()

if parte:
    ob.name = parte
    ob.data.name = parte
    ob.data.materials.clear()
bpy.ops.export_scene.gltf(
    filepath=saida, export_format='GLB', use_selection=False, export_yup=True,
    export_apply=True, export_image_format='AUTO',
    export_texcoords=True, export_normals=True, export_materials='EXPORT',
    export_cameras=False, export_lights=False, export_animations=False,
)
print('OK', saida, os.path.getsize(saida))
