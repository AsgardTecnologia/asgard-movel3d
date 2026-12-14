"""Comprime um .glb com Draco (Blender): importa e exporta igual, só com a malha comprimida.
Uso: blender -b --python draco.py -- entrada.glb saida.glb
"""
import bpy, sys, os

argv = sys.argv[sys.argv.index('--') + 1:]
ent, sai = (os.path.normpath(a) for a in argv[:2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ent)
bpy.ops.export_scene.gltf(
    filepath=sai, export_format='GLB', export_yup=True, export_apply=False,
    export_image_format='AUTO', export_materials='EXPORT', export_cameras=False, export_lights=False,
    export_animations=False, export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=7, export_draco_position_quantization=14,
    export_draco_normal_quantization=10, export_draco_texcoord_quantization=12,
    export_draco_color_quantization=10, export_draco_generic_quantization=12,
)
print('OK', os.path.getsize(ent), '->', os.path.getsize(sai))
