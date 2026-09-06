"""Render the actual shipped GLBs together using Blender Eevee."""
import bpy, math
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
def v(p):return Vector((p[0],-p[2],p[1]))
def add(id,pos,scale=1,yaw=0):
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'public/assets/blender'/f'{id}.glb'))
    added=set(bpy.context.scene.objects)-before
    root=bpy.data.objects.new(id+'_display',None);bpy.context.collection.objects.link(root)
    for o in added:
        if o.parent not in added:o.parent=root
        if o.type=='ARMATURE':
            if o.animation_data:o.animation_data_clear()
            for p in o.pose.bones:p.rotation_mode='XYZ';p.rotation_euler=(0,0,0)
    root.location=v(pos);root.scale=(scale,)*3;root.rotation_euler.z=yaw
    return root
add('croc_olive',(0,.25,-.3),1,math.radians(-65))
add('angler_bush',(-2.1,0,1.2))
add('angler_sport',(-3.1,0,1.2))
add('tourist',(-4,0,1.3))
add('esky',(1.9,0,1.7))
add('can',(1.6,1.08,1.7));add('can',(1.8,1.08,1.7))
for j,id in enumerate(['fish_barra','fish_mullet','fish_trophy','fish_jack','fish_threadfin']):
    add(id,(-2.7+j*1.2,.23,-2),.57,math.radians(90))
for j,id in enumerate(['rod_spin','rod_baitcaster','rod_estuary']):
    o=add(id,(.2+j*.38,.12,1.5));o.rotation_euler.x=math.radians(90)
add('thong',(3.05,.06,-.75));add('repellent',(2.9,0,1.3));add('tackle_box',(3,0,.5),.8)
bpy.ops.mesh.primitive_plane_add(size=200);floor=bpy.context.object
mat=bpy.data.materials.new('Warm studio');mat.diffuse_color=(.24,.28,.20,1);mat.use_nodes=True;mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.24,.28,.20,1);mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.94;floor.data.materials.append(mat)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24
scene.cycles.use_denoising=True
# CPU rendering is deterministic and does not change the user's GPU preferences.
scene.cycles.device='CPU'
scene.world.color=(.3,.3,.3)
for name,power,size,pos in [('Key',1700,7,(1,7,-4)),('Fill',1100,6,(-6,4,1)),('Rim',1300,5,(3,5,5))]:
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;o=bpy.data.objects.new(name,data);scene.collection.objects.link(o);o.location=v(pos);o.rotation_euler=(v((0,.5,0))-o.location).to_track_quat('-Z','Y').to_euler()
data=bpy.data.cameras.new('Showcase camera');cam=bpy.data.objects.new('Showcase camera',data);scene.collection.objects.link(cam);scene.camera=cam
cam.location=v((7,5.3,-10));cam.rotation_euler=(v((-.5,.75,0))-cam.location).to_track_quat('-Z','Y').to_euler();data.type='ORTHO';data.ortho_scale=11
scene.render.resolution_x=1600;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
(ROOT/'art/previews').mkdir(parents=True,exist_ok=True)
scene.render.filepath=str(ROOT/'art/previews/blender-asset-showcase.png')
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/blender/asset-showcase.blend'),compress=True)
bpy.ops.render.render(write_still=True)
