"""Original Cahills game art. Run with Blender --background --python this_file.

All modelling coordinates are metres, game Y-up, forward -Z. V() converts to
Blender Z-up. No downloaded models, add-ons, services or reference textures.
"""
import bpy, math, json, random, sys
from pathlib import Path
from mathutils import Vector
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/blender'
SOURCE = ROOT / 'art/blender'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
random.seed(706)
MANIFEST = []
PARTS = []
MATS = {}
PI = math.pi

def V(p): return Vector((p[0], -p[2], p[1]))
def game(p): return (p.x, p.z, -p.y)
def reset():
    global PARTS, MATS
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    bpy.data.orphans_purge(do_recursive=True)
    PARTS=[]; MATS={}
    bpy.context.scene.render.fps=30
    bpy.context.scene.unit_settings.system='METRIC'

def material(name, color, rough=.65, metal=0, pattern=None):
    if name in MATS: return MATS[name]
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=rough; bs.inputs['Metallic'].default_value=metal
    if pattern:
        n=256; yy,xx=np.mgrid[0:n,0:n]; u=xx/n; v=yy/n
        rng=np.random.default_rng(712)
        grain=rng.random((n,n))
        if pattern=='scales':
            row=np.floor(v*48); sx=(u*32+row*.5)%1; sy=(v*48)%1
            relief=np.clip(np.minimum(np.minimum(sx,1-sx),np.minimum(sy,1-sy))*12,0,1)
            shade=.72+.23*relief+.08*grain
        elif pattern=='bark': shade=.65+.22*np.sin(xx*.39+np.sin(yy*.035)*2)**2+.18*grain
        elif pattern=='cloth': shade=.83+.1*grain+.045*(np.sin(xx*PI/2)*np.sin(yy*PI/2))
        else:
            small=rng.random((16,16));gx=u*16;gy=v*16;ix=gx.astype(int);iy=gy.astype(int);fx=gx-ix;fy=gy-iy
            clouds=(small[iy%16,ix%16]*(1-fx)+small[iy%16,(ix+1)%16]*fx)*(1-fy)+(small[(iy+1)%16,ix%16]*(1-fx)+small[(iy+1)%16,(ix+1)%16]*fx)*fy
            shade=.7+.12*grain+.25*clouds
        pixels=np.ones((n,n,4),dtype=np.float32)
        for k in range(3): pixels[:,:,k]=np.clip(shade*color[k],0,1)
        im=bpy.data.images.new(name+'_albedo',n,n,alpha=True)
        im.pixels.foreach_set(pixels.ravel()); im.pack()
        tex=m.node_tree.nodes.new('ShaderNodeTexImage');tex.image=im
        m.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
        if pattern in ['scales','bark','cloth','noise']:
            h=relief if pattern=='scales' else shade
            dx=(np.roll(h,-1,axis=1)-np.roll(h,1,axis=1))*(1.5 if pattern=='scales' else .55)
            dy=(np.roll(h,-1,axis=0)-np.roll(h,1,axis=0))*(1.5 if pattern=='scales' else .55)
            normal=np.stack((-dx,-dy,np.ones_like(dx)),axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
            npix=np.ones((n,n,4),dtype=np.float32);npix[:,:,:3]=normal*.5+.5
            ni=bpy.data.images.new(name+'_normal',n,n,alpha=True);ni.colorspace_settings.name='Non-Color';ni.pixels.foreach_set(npix.ravel());ni.pack()
            nt=m.node_tree.nodes.new('ShaderNodeTexImage');nt.image=ni
            nm=m.node_tree.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.45 if pattern=='scales' else .22
            m.node_tree.links.new(nt.outputs['Color'],nm.inputs['Color']);m.node_tree.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
    MATS[name]=m; return m

def finish(o,name,mat,bone=None,weight=None,smooth=True):
    o.name=name
    bpy.context.view_layer.objects.active=o
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    o.data.materials.append(mat)
    if smooth:
        for p in o.data.polygons:p.use_smooth=True
    if not o.data.uv_layers:
        uv=o.data.uv_layers.new(name='UVMap')
        for p in o.data.polygons:
            for li in p.loop_indices:
                c=o.data.vertices[o.data.loops[li].vertex_index].co
                uv.data[li].uv=(c.x*.9+c.y*.17,c.z*.9+c.y*.71)
    if bone or weight:
        groups={}
        for vert in o.data.vertices:
            weights=weight(game(vert.co)) if weight else {bone:1}
            for bn,w in weights.items():
                if w<=0:continue
                if bn not in groups:groups[bn]=o.vertex_groups.new(name=bn)
                groups[bn].add([vert.index],w,'REPLACE')
    PARTS.append(o);return o

def uvball(name,p,s,m,bone=None,weight=None,segments=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=12,location=V(p))
    o=bpy.context.object;o.scale=(s[0],s[2],s[1]);return finish(o,name,m,bone,weight)

def cube(name,p,s,m,bone=None,bevel=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=V(p));o=bpy.context.object;o.scale=(s[0],s[2],s[1])
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=o.modifiers.new('Rounded manufactured edges','BEVEL');mod.width=bevel;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(o,name,m,bone,smooth=False)

def tube(name,a,b,r,m,bone=None,r2=None,vertices=12,weight=None):
    va,vb=V(a),V(b);d=vb-va
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r,radius2=r if r2 is None else r2,depth=d.length,location=(va+vb)/2)
    o=bpy.context.object;o.rotation_mode='QUATERNION';o.rotation_quaternion=d.to_track_quat('Z','Y')
    return finish(o,name,m,bone,weight)

def ring(name,p,r,thickness,m,bone=None,axis=(0,0,1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=thickness,major_segments=20,minor_segments=6,location=V(p))
    o=bpy.context.object;o.rotation_mode='QUATERNION';o.rotation_quaternion=V(axis).to_track_quat('Z','Y')
    return finish(o,name,m,bone)

def mesh_obj(name,verts,faces,m,bone=None,weight=None,uvs=None,smooth=True):
    d=bpy.data.meshes.new(name);d.from_pydata([V(v) for v in verts],[],faces);d.update()
    o=bpy.data.objects.new(name,d);bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    if uvs:
        uv=d.uv_layers.new(name='UVMap')
        for i,loop in enumerate(d.loops):uv.data[i].uv=uvs[loop.vertex_index]
    return finish(o,name,m,bone,weight,smooth)

def loft(name,sections,m,bone=None,weight=None,n=24,flat=1):
    # z, half width, top height, bottom height, centre height
    verts=[];uv=[];faces=[]
    for j,(z,w,t,b,cy) in enumerate(sections):
        for i in range(n+1):
            a=i/n*2*PI; sn,cs=math.sin(a),math.cos(a)
            verts.append((math.copysign(abs(sn)**flat,sn)*w,cy+cs*(t if cs>=0 else b),z));uv.append((i/n,j/(len(sections)-1)))
            if j and i: k=j*(n+1)+i;faces.append((k-n-2,k-n-1,k,k-1))
    faces += [tuple(reversed(range(n+1))),tuple(range((len(sections)-1)*(n+1),len(verts)))]
    return mesh_obj(name,verts,faces,m,bone,weight,uv)

def fin(name,points,m,bone):
    # Double face for thin fins; edge rays provide readable relief.
    verts=points+[(x+.007,y,z) for x,y,z in points];n=len(points)
    faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh_obj(name,verts,faces,m,bone,smooth=False)

def rig(name,bones):
    data=bpy.data.armatures.new(name+'_skeleton');arm=bpy.data.objects.new(name+'_rig',data);bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
    for bn,p,parent in bones:
        b=data.edit_bones.new(bn);b.head=V(p);b.tail=V((p[0],p[1]+.15,p[2]))
        if parent:b.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    # Join geometry but retain per-part/material UVs and vertex weights.
    objs=list(PARTS);bpy.ops.object.select_all(action='DESELECT')
    for o in objs:o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0];bpy.ops.object.join();skin=objs[0];skin.name=name+'_skin'
    mod=skin.modifiers.new('Weighted deformation','ARMATURE');mod.object=arm;skin.parent=arm
    arm.show_in_front=True;data.display_type='STICK'
    return arm,skin

def socket(arm,name,bone,p):
    o=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(o);o.parent=arm;o.parent_type='BONE';o.parent_bone=bone
    bpy.context.view_layer.update()
    # Bone children are measured from the bone tail in Blender.
    o.location=arm.data.bones[bone].matrix_local.inverted() @ V(p) - Vector((0,.15,0))
    o.rotation_euler=(-PI/2,0,0)
    return o

def animate(arm,name,seconds,fn):
    arm.animation_data_create();action=bpy.data.actions.new(name);arm.animation_data.action=action
    frames=round(seconds*30)
    for frame in range(0,frames+1,3):
        t=frame/frames
        values=fn(t)
        for pb in arm.pose.bones:
            pb.rotation_mode='XYZ'; rx,ry,rz=values.get(pb.name,(0,0,0))
            # Rest bones point up: local X = game X, local Y = game Y.
            pb.rotation_euler=(rx,ry,rz);pb.keyframe_insert('rotation_euler',frame=frame)
    track=arm.animation_data.nla_tracks.new();track.name=name;track.strips.new(name,0,action)
    arm.animation_data.action=None
    return action

def save_asset(key,kind,arm=None):
    if not arm:
        bpy.ops.object.select_all(action='DESELECT')
        for o in PARTS:o.select_set(True)
        bpy.context.view_layer.objects.active=PARTS[0];bpy.ops.object.join();PARTS[0].name=key
    bpy.context.scene.frame_set(0)
    if arm:
        for t in arm.animation_data.nla_tracks if arm.animation_data else []:t.mute=True
        for p in arm.pose.bones:p.rotation_euler=(0,0,0)
    bpy.context.view_layer.update()
    objects=[o for o in bpy.context.scene.objects if o.type in {'MESH','ARMATURE','EMPTY'}]
    triangles=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in objects if o.type=='MESH')
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(key+'.blend')),compress=True)
    if arm and arm.animation_data:
        for t in arm.animation_data.nla_tracks:t.mute=False
    bpy.ops.export_scene.gltf(filepath=str(OUT/(key+'.glb')),export_format='GLB',export_animations=bool(arm),export_animation_mode='NLA_TRACKS',export_yup=True,export_skins=True,export_all_influences=False,export_def_bones=False,export_materials='EXPORT',export_extras=True)
    record={'id':key,'kind':kind,'url':'/assets/blender/'+key+'.glb','source':'art/blender/'+key+'.blend','triangles':triangles,'bones':len(arm.data.bones) if arm else 0,'animations':[a.name for a in bpy.data.actions],'bytes':(OUT/(key+'.glb')).stat().st_size,'status':'built'}
    MANIFEST.append(record);print('ASSET_COMPLETE',json.dumps(record),flush=True)

def weights_chain(z,names,centres):
    if z<=centres[0]:return {names[0]:1}
    for i in range(len(centres)-1):
        if z<=centres[i+1]:
            t=(z-centres[i])/(centres[i+1]-centres[i]);return {names[i]:1-t,names[i+1]:t}
    return {names[-1]:1}

def fish(key,kind):
    reset(); colors={'barra':(.53,.61,.52),'mullet':(.53,.65,.65),'trophy':(.78,.59,.24),'jack':(.66,.24,.14),'threadfin':(.7,.64,.41)}
    skin=material('Scales',colors[kind],.32,.3,'scales');belly=material('Pearl belly',(.79,.78,.63),.4,.15,'scales');dark=material('Dorsal',tuple(c*.52 for c in colors[kind]),.48)
    finmat=material('Fin membranes',tuple(c*.75 for c in colors[kind]),.46,.12);ray=material('Fin rays',(.56,.54,.38),.45)
    eye=material('Eye gold',(.77,.61,.23),.25);pupil=material('Black glass',(.009,.014,.012),.12);mouth=material('Mouth',(.24,.12,.10),.7)
    slim=.69 if kind in ('mullet','threadfin') else .9 if kind=='jack' else 1
    chain=lambda p:weights_chain(p[2],['Body','Tail1','Tail2'],[.1,.46,.79])
    sections=[(-.70,.045,.06,.08,0),(-.62,.15,.19,.17,.025),(-.46,.20,.27,.23,.025),(-.18,.205,.32,.25,0),(.12,.18,.28,.23,0),(.4,.12,.18,.15,0),(.62,.062,.08,.08,0),(.79,.032,.04,.04,0)]
    sections=[(z,w*slim,t*slim,b*slim,cy) for z,w,t,b,cy in sections]
    loft('Continuous scaled fish',sections,skin,weight=chain,n=32)
    loft('Pale ventral surface',[(z,w*.86,t*.13,b*.38,cy-b*.69) for z,w,t,b,cy in sections[1:-1]],belly,weight=chain)
    ring('Thick lip',(0,-.025,-.69),.079 if kind!='mullet' else .049,.015,skin,'Jaw')
    uvball('Mouth cavity',(0,-.025,-.699),(.065,.065,.009),mouth,'Jaw')
    for s in [-1,1]:
        uvball('Eye socket',(s*.143*slim,.11,-.565),(.03,.044,.047),eye,'Body')
        uvball('Pupil',(s*.168*slim,.114,-.576),(.012,.028,.029),pupil,'Body')
        uvball('Eye catchlight',(s*.177*slim,.127,-.591),(.005,.009,.008),belly,'Body')
        for j in range(9):
            t=j/8; a=PI*.14+t*PI*.78
            x=s*(.188*slim);y=math.cos(a)*.22;z=-.38+math.sin(a)*.065
            tube('Gill rim',(x,y,z),(x, y-.028,z+.007),.007,dark,'Body')
        fin('Pectoral fin',[(s*.15,-.04,-.33),(s*.41,-.18,-.01),(s*.32,-.21,.15),(s*.16,-.09,-.13)],finmat,'FinL' if s<0 else 'FinR')
        for j in range(5):tube('Pectoral rays',(s*.16,-.07,-.31),(s*(.31+j*.021),-.17,-.01+j*.024),.004,ray,'FinL' if s<0 else 'FinR')
        if kind=='threadfin':
            for j in range(5):tube('Threadfin filament',(s*.17,-.1,-.21),(s*(.28+j*.03),-.35,.39+j*.07),.004,belly,'FinL' if s<0 else 'FinR')
        if kind=='mullet':
            for j in range(4):tube('Mullet lateral stripe',(s*.15*slim,(j-1.5)*.054,-.39),(s*.115*slim,(j-1.5)*.04,.34),.004,dark,'Body')
    dorsal=[(0,.2*slim,-.4)]
    for j in range(9):dorsal.append((0,(.31+(0.14 if j%2==0 else .035))*slim,-.32+j*.085))
    dorsal.append((0,.13*slim,.43));fin('Spiny dorsal',dorsal,finmat,'Body')
    for j in range(9):tube('Dorsal spine',(0,.20*slim,-.32+j*.085),dorsal[j+1],.005,ray,'Body',r2=.001)
    fork=kind in ('mullet','threadfin')
    tail=[(0,0,.69),(0,.3,.99),(0,.32,1.14),(0,.04,.98),(0,-.3,1.14),(0,-.3,.99)] if fork else [(0,0,.68),(0,.27,.94),(0,.26,1.09),(0,.14,1.15),(0,-.15,1.15),(0,-.27,1.07),(0,-.25,.94)]
    fin('Caudal fin',tail,finmat,'Tail2')
    for j in range(9):tube('Caudal ray',(0,0,.73),(0,(j-4)*.059,1.09),.004,ray,'Tail2')
    fin('Anal fin',[(0,-.14,.24),(0,-.36,.43),(0,-.17,.53)],finmat,'Tail1')
    if kind=='trophy':cube('Trophy red tag',(.2,.2,-.2),(.015,.07,.17),material('Tag red',(.8,.1,.045)),'Body',.008)
    bones=[('Body',(0,0,0),None),('Tail1',(0,0,.32),'Body'),('Tail2',(0,0,.66),'Tail1'),('Jaw',(0,-.04,-.47),'Body'),('FinL',(-.15,0,-.3),'Body'),('FinR',(.15,0,-.3),'Body')]
    arm,_=rig(key,bones)
    for clip,seconds,amp in [('idle',2,.06),('swim',1.2,.28),('struggle',.6,.55),('flop',.9,.65),('held',1,.19)]:
        animate(arm,clip,seconds,lambda t,a=amp,c=clip:{'Tail1':(0,math.sin(t*2*PI)*a,0),'Tail2':(0,math.sin(t*2*PI-1)*a*1.35,0),'Body':(math.sin(t*2*PI)*.12 if c=='flop' else 0,0,math.sin(t*2*PI)*.19 if c=='flop' else 0),'Jaw':(-abs(math.sin(t*2*PI))*.14,0,0),'FinL':(0,math.sin(t*2*PI)*.18,.1),'FinR':(0,-math.sin(t*2*PI)*.18,-.1)})
    save_asset(key,'fish',arm)

def croc(key,variant):
    reset();colors=[(.29,.32,.18),(.17,.205,.16),(.46,.42,.28)];c=colors[variant]
    hide=material('Crocodile hide',c,.52,0,'scales');belly=material('Belly plates',(.49,.45,.31),.72,0,'scales');armour=material('Osteoderms',tuple(v*.72 for v in c),.61,0,'scales')
    mouth=material('Mouth lining',(.27,.14,.11),.72);ivory=material('Worn ivory',(.72,.68,.47),.44);black=material('Pupil and nostrils',(.009,.012,.008),.18);gold=material('Amber eyes',(.49,.34,.055),.22)
    width=1.05 if variant==1 else .96 if variant==2 else 1
    chain=lambda p:weights_chain(p[2],['Body','Tail1','Tail2','Tail3','Tail4'],[.5,.9,1.34,1.79,2.24])
    sections=[(-.8,.21,.16,.16,0),(-.6,.35,.21,.20,0),(-.28,.46,.235,.22,0),(.15,.46,.21,.225,0),(.52,.37,.19,.19,0),(.84,.255,.15,.145,0),(1.1,.19,.12,.105,0),(1.4,.13,.1,.08,0),(1.73,.082,.075,.055,0),(2.02,.039,.047,.025,0),(2.35,.006,.014,.009,0)]
    loft('Continuous body and tail',[(z,w*width,t,b,cy) for z,w,t,b,cy in sections],hide,weight=chain,n=32,flat=.86)
    headsecs=[(-2.15,.055,.031,.028,.19),(-2.09,.115,.053,.028,.18),(-1.9,.146,.062,.03,.165),(-1.57,.177,.065,.044,.14),(-1.27,.219,.102,.065,.12),(-1.04,.3,.15,.11,.1),(-.78,.28,.16,.12,.045),(-.64,.16,.09,.08,.01)]
    loft('Upper skull',[(z,w*width,t,b,y) for z,w,t,b,y in headsecs],hide,'Head',n=32,flat=.7)
    loft('Lower jaw',[(-2.13,.025,.015,.02,.133),(-2.07,.109,.018,.043,.127),(-1.8,.142,.022,.052,.109),(-1.44,.18,.025,.061,.08),(-1.1,.265,.03,.069,.043),(-.76,.2,.035,.081,-.016)],belly,'Jaw',flat=.7)
    loft('Tongue',[(-2.05,.083,.009,.005,.151),(-1.7,.115,.014,.005,.134),(-1.35,.16,.012,.004,.115),(-.97,.21,.009,.008,.081)],mouth,'Jaw')
    for side in [-1,1]:
        uvball('Raised brow',(side*.235,.27,-1.04),(.093,.061,.148),hide,'Head')
        uvball('Inset eye',(side*.265,.303,-1.11),(.029,.023,.025),gold,'Head')
        uvball('Slit pupil',(side*.279,.311,-1.124),(.006,.016,.008),black,'Head')
        uvball('Nasal bump',(side*.059,.244,-2.035),(.045,.025,.061),hide,'Head')
        uvball('Nostril',(side*.061,.264,-2.047),(.013,.006,.021),black,'Head')
        for j in range(18):
            t=j/17;z=-2.04+t*1.16;w=(.112+t*.145)*width;h=.031+(.039 if j%5==1 else .005)+j%3*.008
            tube('Upper conical tooth',(side*w,.13-t*.065,z),(side*(w+.006),.13-t*.065-h,z),.012,ivory,'Head',r2=.001,vertices=7)
            tube('Lower conical tooth',(side*(w-.008),.147-t*.072,z+.027),(side*(w-.008),.147-t*.072+h*.75,z+.027),.01,ivory,'Jaw',r2=.001,vertices=7)
        for back in [False,True]:
            z=.52 if back else -.47;bn=('Rear' if back else 'Front')+('L' if side<0 else 'R')
            tube('Upper limb',(side*.3,-.04,z),(side*.56,-.13,z+.13),.108,hide,bn,r2=.073)
            tube('Lower limb',(side*.56,-.13,z+.13),(side*.55,-.18,z+.36),.071,hide,bn,r2=.038)
            uvball('Foot',(side*.53,-.19,z+.36),(.09,.04,.1),hide,bn)
            for j in range(4):
                x=side*(.46+j*.045);end=z+.49+(j==1)*.035
                tube('Toe',(x,-.18,z+.34),(x+side*.022,-.21,end),.019,hide,bn,r2=.009)
                tube('Claw',(x+side*.022,-.21,end),(x+side*.025,-.217,end+.04),.01,ivory,bn,r2=0)
    for row in range(22):
        z=-.56+row*.128;rear=max(0,z-.62);w=max(.018,.32-rear*.185);h=max(.03,.226-max(0,z-.25)*.106)
        for col in ([-2,-1,0,1,2] if row<10 else [-1,1] if row<17 else [0]):
            x=col*w*.37;bn=max(chain((x,0,z)),key=chain((x,0,z)).get)
            cube('Armour plate',(x,h-abs(col)*.009,z),(.08 if row<10 else .045,.027,.095),armour,bn,.007)
            if abs(col)<2:tube('Raised keel',(x,h+.013,z-.035),(x,h+.055,z+.025),.021,armour,bn,r2=.006,vertices=5)
    if variant==2:
        scar=material('Old healed scars',(.62,.55,.38),.9)
        for j in range(4):tube('Snout scar',(-.16,.226,-1.48+j*.09),(.12,.239,-1.40+j*.09),.009,scar,'Head')
    bones=[('Body',(0,0,0),None),('Head',(0,.07,-.7),'Body'),('Jaw',(0,.07,-.7),'Body')]
    for i,z in enumerate([.79,1.18,1.57,1.96]):bones.append(('Tail'+str(i+1),(0,0,z),'Body' if i==0 else 'Tail'+str(i)))
    for side in [-1,1]:
        for back in [False,True]:bones.append((('Rear' if back else 'Front')+('L' if side<0 else 'R'),(side*.3,-.06,.52 if back else -.47),'Body'))
    arm,_=rig(key,bones);socket(arm,'mouth_socket','Head',(0,.15,-1.83))
    def pose(t,clip):
        p={};a=.12 if clip in ['swim','retreat'] else .045
        for i in range(4):p['Tail'+str(i+1)]=(0,math.sin(t*2*PI-i*.65)*a,0)
        for i,b in enumerate(['FrontL','FrontR','RearL','RearR']):p[b]=(math.sin(t*2*PI+i*PI)*(.4 if clip=='crawl' else .06),0,0)
        if clip in ['lunge','bite']:p.update(Head=(math.sin(t*PI)*.16,0,0),Jaw=(-math.sin(t*PI)*.68,0,0))
        if clip=='death_roll':p['Body']=(0,0,t*2*PI)
        return p
    for clip,secs in [('idle',3),('swim',2),('crawl',1.4),('lunge',.6),('bite',.6),('death_roll',1.2),('retreat',1.5)]:animate(arm,clip,secs,lambda t,c=clip:pose(t,c))
    save_asset(key,'crocodile',arm)

def human(key,variant):
    reset();skin=material('Skin',[(.64,.39,.23),(.36,.21,.12),(.77,.53,.35)][variant],.68,0,'noise')
    shirt=material('Shirt',[(.22,.36,.28),(.29,.42,.5),(.67,.43,.23)][variant],.88,0,'cloth');shorts=material('Shorts',(.16,.21,.18),.92,0,'cloth')
    hat=material('Hat canvas',(.57,.49,.32),.93,0,'cloth');dark=material('Dark trim',(.058,.069,.048),.68);rubber=material('Sandals',(.10,.22,.18),.85)
    lens=material('Sunglasses',(.018,.041,.039),.13,.5);metal=material('Metal',(.49,.52,.48),.35,.65)
    # Anatomical garment loft along height using a rotated mesh, continuous rather than box torso.
    verts=[];faces=[];sections=[(.73,.245,.154),(.89,.24,.16),(1.08,.255,.157),(1.29,.29,.16),(1.43,.265,.145),(1.49,.15,.10)]
    for j,(y,w,d) in enumerate(sections):
        for i in range(24):
            a=i/24*2*PI;verts.append((math.sin(a)*w,y,math.cos(a)*d))
            if j:faces.append(((j-1)*24+i,(j-1)*24+(i+1)%24,j*24+(i+1)%24,j*24+i))
    faces.extend([tuple(reversed(range(24))),tuple(range(120,144))]);mesh_obj('Tailored shirt',verts,faces,shirt,weight=lambda p:weights_chain(p[1],['Hips','Spine'],[.83,1.2]))
    uvball('Pelvis',(0,.74,0),(.26,.17,.157),shorts,'Hips')
    tube('Neck',(0,1.43,0),(0,1.6,0),.086,skin,'Head')
    uvball('Head',(0,1.68,-.005),(.169,.219,.15),skin,'Head',segments=24)
    uvball('Jaw and chin',(0,1.58,-.04),(.128,.115,.124),skin,'Head')
    uvball('Nose',(0,1.68,-.156),(.04,.052,.05),skin,'Head')
    tube('Mouth',(-.053,1.59,-.152),(.053,1.59,-.152),.007,dark,'Head')
    for s in [-1,1]:
        uvball('Ear',(s*.171,1.69,.003),(.028,.054,.029),skin,'Head')
        cube('Sunglass lens',(s*.082,1.725,-.147),(.132,.058,.022),lens,'Head',.018)
        tube('Eyewear temple',(s*.146,1.73,-.14),(s*.17,1.73,.025),.009,dark,'Head')
        cube('Shirt pocket',(s*.13,1.27,-.165),(.14,.133,.018),shirt,'Spine',.013)
        tube('Pocket seam',(s*.13-.058,1.323,-.181),(s*.13+.058,1.323,-.181),.003,hat,'Spine')
    tube('Glasses bridge',(-.02,1.725,-.157),(.02,1.725,-.157),.009,dark,'Head')
    for j in range(5):uvball('Shirt button',(0,1.03+j*.075,-.169),(.009,.009,.007),hat,'Spine',segments=8)
    if variant==1:
        uvball('Cap crown',(0,1.848,0),(.181,.107,.16),shirt,'Head')
        uvball('Cap peak',(0,1.84,-.19),(.183,.013,.144),shirt,'Head')
    else:
        uvball('Hat brim',(0,1.855,0),(.31,.019,.282),hat,'Head')
        tube('Hat crown',(0,1.86,0),(0,2.01,0),.179,hat,'Head',r2=.149,vertices=24)
        tube('Hat band',(0,1.875,0),(0,1.914,0),.18,dark,'Head',r2=.171,vertices=24)
    bones=[('Hips',(0,.74,0),None),('Spine',(0,.86,0),'Hips'),('Head',(0,1.48,0),'Spine')]
    for s in [-1,1]:
        suffix='L' if s<0 else 'R';upper='Arm'+suffix;lower='Forearm'+suffix;hand='Hand'+suffix;thigh='Thigh'+suffix;shin='Shin'+suffix;foot='Foot'+suffix
        shoulder=(s*.295,1.39,0);elbow=(s*.335,1.115,-.115);wrist=(s*.33,1.05,-.36)
        tube('Sleeve',shoulder,(s*.32,1.23,-.07),.101,shirt,upper,r2=.09)
        tube('Upper arm',shoulder,elbow,.083,skin,upper,r2=.065)
        uvball('Elbow',elbow,(.067,.07,.064),skin,lower)
        tube('Forearm',elbow,wrist,.069,skin,lower,r2=.048)
        uvball('Palm',(s*.33,1.047,-.4),(.056,.071,.075),skin,hand)
        for j in range(4):
            x=s*(.292+j*.024);tube('Curled finger',(x,1.08,-.414),(x,1.01,-.454),.011,skin,hand,r2=.008)
        tube('Thumb',(s*.287,1.08,-.37),(s*.273,1.035,-.405),.019,skin,hand,r2=.012)
        tube('Short leg',(s*.146,.76,0),(s*.155,.5,.013),.119,shorts,thigh,r2=.104)
        tube('Thigh',(s*.146,.66,0),(s*.155,.38,.023),.087,skin,thigh,r2=.073)
        uvball('Knee',(s*.155,.38,.018),(.074,.077,.074),skin,shin)
        tube('Calf',(s*.155,.38,.021),(s*.157,.09,.035),.073,skin,shin,r2=.045)
        uvball('Bare foot',(s*.157,.078,-.058),(.078,.053,.142),skin,foot)
        uvball('Sandal sole',(s*.157,.032,-.053),(.085,.025,.161),rubber,foot)
        for dx in [-.055,.055]:tube('Sandal strap',(s*.157,.122,-.12),(s*.157+dx,.065,.014),.014,hat,foot)
        bones.extend([(upper,shoulder,'Spine'),(lower,elbow,upper),(hand,wrist,lower),(thigh,(s*.15,.69,0),'Hips'),(shin,(s*.155,.38,.02),thigh),(foot,(s*.157,.09,.03),shin)])
    if variant==2:
        pack=material('Backpack olive',(.25,.31,.18),.9,0,'cloth')
        cube('Backpack',(0,1.17,.244),(.40,.51,.23),pack,'Spine',.075)
        cube('Pack pocket',(0,1.09,.375),(.29,.23,.07),hat,'Spine',.035)
        for s in [-1,1]:tube('Shoulder straps',(s*.2,1.44,.17),(s*.21,1.08,-.17),.022,dark,'Spine')
        cube('Phone',(.33,1.09,-.46),(.10,.17,.024),dark,'HandR',.014)
    arm,_=rig(key,bones);socket(arm,'grip_socket','HandR',(.33,1.02,-.40));socket(arm,'left_grip_socket','HandL',(-.33,1.02,-.4))
    def pose(t,clip):
        s=math.sin(t*2*PI);p={'Spine':(s*.018,0,0)}
        if clip in ['walk','run','panic','grabbed']:
            a=.46 if clip=='walk' else .72
            p.update(ThighL=(s*a,0,0),ThighR=(-s*a,0,0),ShinL=(max(0,-s)*a,0,0),ShinR=(max(0,s)*a,0,0),ArmL=(-s*a*.5,0,.08),ArmR=(s*a*.5,0,-.08))
        if clip=='cast':
            a=math.sin(t*PI)*2.3;p.update(ArmR=(a,0,-.12),ArmL=(a*.8,0,.12),Spine=(math.sin(t*2*PI)*.2,0,0))
        if clip=='reel':p.update(ForearmL=(s*.14,0,s*.15),HandL=(0,0,s*.4))
        if clip=='celebrate':p.update(ArmL=(2.25+s*.14,0,.45),ArmR=(2.25-s*.14,0,-.45),ThighL=(s*.13,0,0),ThighR=(-s*.13,0,0))
        if clip=='panic':p.update(ArmL=(1.8+s*.3,0,.4),ArmR=(1.8-s*.3,0,-.4))
        if clip=='grabbed':p.update(ArmL=(1.5+s*.45,0,.4),ArmR=(1.5-s*.45,0,-.4))
        if clip=='slap':p.update(ArmL=(math.sin(t*PI)*1.4,math.sin(t*PI)*-.6,0))
        return p
    for clip,secs in [('idle',3),('walk',1),('run',.65),('cast',1),('reel',.8),('celebrate',1.2),('panic',.6),('grabbed',.7),('slap',.5)]:animate(arm,clip,secs,lambda t,c=clip:pose(t,c))
    save_asset(key,'character',arm)

def rod(key,variant):
    reset();cork=material('Cork grip',(.49,.34,.17),.92,0,'noise');blank=material('Rod finish',[(.048,.065,.054),(.12,.14,.12),(.08,.24,.36)][variant],.32,.3)
    metal=material('Reel alloy',(.52,.59,.57),.26,.8);rubber=material('EVA grip',(.018,.025,.022),.85);gold=material('Bindings',(.59,.43,.16),.38,.55)
    tube('Butt grip',(0,0,.22),(0,0,-.36),.036,cork if variant==0 else rubber,'Grip',r2=.029,vertices=16)
    for j in range(7):ring('Grip detail',(0,0,.12-j*.07),.036,.003,rubber,'Grip')
    tube('Reel seat',(0,0,-.31),(0,0,-.55),.029,metal,'Grip',r2=.024)
    bones=[('Grip',(0,0,0),None)];names=['Blank1','Blank2','Blank3','Blank4'];centres=[-.52,-1.09,-1.66,-2.23]
    for i,bn in enumerate(names):
        z=centres[i];y=(-z-.4)*.075;bones.append((bn,(0,y,z),'Grip' if i==0 else names[i-1]))
        end=z-.57;tube('Flexible carbon blank',(0,y,z),(0,(-end-.4)*.075,end),.018-i*.0037,blank,bn,r2=.014-i*.0037,vertices=12)
        for off in [0,.027]:ring('Guide bindings',(0,y,z-.06-off),.019-i*.0035,.003,gold,bn)
        ring('Line guide',(0,y+.044-i*.006,z-.13),.031-i*.005,.0036,metal,bn)
        tube('Guide foot',(0,y,z-.18),(0,y+.037,z-.13),.0038,metal,bn)
    bones.append(('Crank',(-.112,-.09,-.17),'Grip'))
    if variant==1:
        cube('Baitcaster housing',(0,.073,-.2),(.15,.11,.15),blank,'Grip',.035)
        tube('Spool',(-.10,.085,-.21),(.10,.085,-.21),.059,metal,'Grip',vertices=20)
    else:
        tube('Reel stem',(0,0,-.16),(0,-.13,-.17),.017,metal,'Grip')
        tube('Spinning reel spool',(0,-.14,-.07),(0,-.14,-.24),.075,metal,'Grip',vertices=24)
        for j in range(7):ring('Wound line',(0,-.14,-.12-j*.013),.076,.0035,gold,'Grip')
        ring('Bail wire',(0,-.14,-.24),.103,.004,metal,'Crank')
    tube('Reel crank',(-.11,-.09,-.17),(-.14,-.2,-.17),.013,metal,'Crank')
    uvball('Crank handle',(-.17,-.2,-.17),(.044,.024,.029),rubber,'Crank')
    arm,_=rig(key,bones);socket(arm,'tip_socket','Blank4',(0,.18,-2.8));socket(arm,'reel_socket','Crank',(-.14,-.2,-.17))
    animate(arm,'idle',2,lambda t:{})
    animate(arm,'flex',1,lambda t:{n:(math.sin(t*PI)*(.08+i*.022),0,0) for i,n in enumerate(names)})
    animate(arm,'reel',.6,lambda t:{'Crank':(t*2*PI,0,0)})
    save_asset(key,'rod',arm)

def prop(key):
    reset();metal=material('Galvanised metal',(.49,.53,.49),.32,.65);green=material('Green enamel',(.055,.25,.17),.43,.16);cream=material('Cream plastic',(.76,.72,.54),.75);dark=material('Black rubber',(.03,.042,.033),.85);wood=material('Weathered wood',(.37,.27,.15),.92,0,'bark')
    arm=None
    if key=='esky':
        cube('Insulated tub',(0,.46,0),(1.7,.9,1.06),green,'Base',.09)
        cube('Lid',(0,.99,0),(1.77,.17,1.12),cream,'Lid',.06)
        cube('Front latch',(0,.73,.55),(.15,.18,.055),cream,'Base',.014)
        for s in [-1,1]:
            tube('Handle',(s*.873,.66,-.24),(s*.873,.66,.24),.037,cream,'Base')
            for z in [-.24,.24]:tube('Handle lug',(s*.81,.61,z),(s*.873,.66,z),.045,cream,'Base')
        arm,_=rig(key,[('Base',(0,0,0),None),('Lid',(0,.92,-.53),'Base')]);animate(arm,'idle',1,lambda t:{});animate(arm,'open',1.2,lambda t:{'Lid':(min(1,t*2)*-1.2,0,0)});animate(arm,'close',1.2,lambda t:{'Lid':((1-min(1,t*2))*-1.2,0,0)})
    elif key=='thong' or key=='turbo':
        for dx in ([0] if key=='thong' else [-.17,.17]):
            uvball('Rubber sole',(dx,.032,0),(.15,.035,.31),green)
            uvball('Footbed',(dx,.06,0),(.14,.017,.296),cream)
            for s in [-1,1]:tube('Y strap',(dx,.14,-.15),(dx+s*.115,.07,.07),.024,green)
            tube('Toe post',(dx,.055,-.15),(dx,.14,-.15),.024,green)
    elif key=='spear':
        tube('Spear shaft',(0,0,.58),(0,0,-1.66),.021,wood,r2=.014)
        for i in range(9):ring('Binding',(0,0,-1.55+i*.035),.024,.004,dark)
        mesh_obj('Steel spear point',[(0,.026,-1.61),(-.065,0,-1.7),(0,0,-1.97),(.065,0,-1.7),(0,-.026,-1.61)],[(0,1,2),(0,2,3),(4,2,1),(4,3,2),(0,3,4,1)],metal)
    elif key in ['can','repellent','bait_tub','bucket']:
        r=.083 if key=='can' else .12 if key=='repellent' else .22;h=.25 if key=='can' else .4 if key=='repellent' else .34
        tube('Container',(0,0,0),(0,h,0),r,green,r2=r*.96,vertices=24)
        tube('Lid rim',(0,h,0),(0,h+.012,0),r,metal if key in ['can','repellent'] else cream,vertices=24)
        if key=='can':ring('Pull tab',(0,h+.018,0),.024,.007,metal,axis=(0,1,0))
        if key=='repellent':cube('Spray nozzle',(0,h+.035,0),(.09,.05,.055),dark,bevel=.009)
        if key=='bucket':ring('Bucket handle',(0,h,0),r*.97,.012,metal)
    elif key=='power_reel':
        cube('Winch base',(0,.08,0),(.38,.12,.28),dark)
        tube('Drum',(-.16,.26,0),(.16,.26,0),.14,metal)
        for j in range(9):ring('Cable',(-.13+j*.032,.26,0),.143,.006,green,axis=(1,0,0))
    elif key=='tackle_box':
        cube('Box',(0,.14,0),(.6,.28,.34),green,bevel=.025);cube('Lid',(0,.3,0),(.62,.07,.36),cream)
        cube('Latch',(0,.23,.181),(.08,.10,.022),metal);tube('Carry handle',(-.1,.38,0),(.1,.38,0),.027,dark)
    elif key=='float':
        red=material('Float orange',(.85,.16,.036),.4)
        uvball('Float body',(0,0,0),(.058,.12,.058),cream);uvball('Float cap',(0,.065,0),(.054,.07,.054),red)
        tube('Float stem',(0,-.20,0),(0,.2,0),.009,dark)
    elif key=='lure':
        uvball('Lure body',(0,0,0),(.04,.047,.15),green);cube('Diving lip',(0,-.024,-.16),(.07,.008,.09),cream)
        for z in [-.02,.12]:ring('Lure hook',(0,-.068,z),.034,.005,metal)
    elif key=='chum':
        flesh=material('Fish scraps',(.54,.26,.17),.9)
        for i in range(7):uvball('Scrap',((i%3-1)*.06,(i%2)*.03,(i//3-1)*.045),(.045,.025,.03),flesh,segments=10)
    elif key in ['hand_right','hand_left']:
        skin=material('Skin',(.64,.39,.23),.74,0,'noise');shirt=material('Sleeve',(.22,.36,.28),.9,0,'cloth')
        if key=='hand_right':a=(.62,-.78,-.2);b=(.37,-.43,-.62);p=(.37,-.42,-.66)
        else:a=(-.19,-.24,.28);b=(0,0,0);p=(0,0,-.01)
        tube('Forearm',a,b,.072,skin,'Hand',r2=.05);uvball('Palm',p,(.065,.073,.09),skin,'Hand')
        for i in range(4):tube('Finger',(p[0]-.043+i*.026,p[1]+.029,p[2]-.032),(p[0]-.043+i*.026,p[1]-.042,p[2]-.075),.012,skin,'Hand',r2=.009)
        tube('Thumb',(p[0]-.055,p[1]+.04,p[2]),(p[0]-.065,p[1]-.01,p[2]-.04),.02,skin,'Hand')
        sleeveEnd=tuple(a[i]*.68+b[i]*.32 for i in range(3));tube('Sleeve',a,sleeveEnd,.091,shirt,'Hand',r2=.078)
        arm,_=rig(key,[('Hand',p,None)]);animate(arm,'idle',2,lambda t:{'Hand':(0,0,math.sin(t*2*PI)*.015)})
    save_asset(key,'equipment',arm)

def vegetation(key):
    reset();bark=material('Paperbark',(.45,.43,.32),.96,0,'bark');leaf=material('Leaf green',(.18,.26,.075),.94,0,'noise');leaf2=material('Leaf sunlit',(.31,.36,.12),.95);seed=material('Reed heads',(.33,.23,.1),1)
    rng=random.Random(533)
    if key=='tree_paperbark':
        # Transparent leaf sprays provide a full canopy at a small triangle cost.
        canopy=material('Leaf sprays',(.28,.35,.13),.96)
        n=512;yy,xx=np.mgrid[0:n,0:n];u=xx/n;v=yy/n;pixels=np.zeros((n,n,4),dtype=np.float32);pixels[:,:,:3]=(.2,.29,.08)
        lr=random.Random(975)
        for j in range(68):
            cx=lr.uniform(.07,.93);cy=lr.uniform(.08,.92);angle=lr.random()*PI;dx=u-cx;dy=v-cy
            lx=dx*math.cos(angle)+dy*math.sin(angle);ly=-dx*math.sin(angle)+dy*math.cos(angle)
            mask=(lx/.062)**2+(ly/.017)**2<1;shade=lr.uniform(.78,1.22)
            pixels[mask,:3]=np.array([.24,.33,.095])*shade;pixels[mask,3]=1
        image=bpy.data.images.new('Original paperbark leaf spray',n,n,alpha=True);image.pixels.foreach_set(pixels.ravel());image.pack()
        nodes=canopy.node_tree.nodes;links=canopy.node_tree.links;tex=nodes.new('ShaderNodeTexImage');tex.image=image;bs=nodes.get('Principled BSDF');cut=nodes.new('ShaderNodeMath');cut.operation='GREATER_THAN';cut.inputs[1].default_value=.45
        links.new(tex.outputs['Color'],bs.inputs['Base Color']);links.new(tex.outputs['Alpha'],cut.inputs[0]);links.new(cut.outputs[0],bs.inputs['Alpha']);canopy.use_backface_culling=False
        tube('Trunk',(0,0,0),(.35,6.6,.14),.26,bark,r2=.10)
        for j in range(8):
            a=j*2.399;end=(math.sin(a)*(1.5+rng.random()),5+rng.random()*3,math.cos(a)*2)
            tube('Branch',(.18,3.5,.08),end,.1,bark,r2=.019)
            for k in range(14):
                p=Vector((end[0]+rng.uniform(-1,1),end[1]+rng.uniform(-.8,.8),end[2]+rng.uniform(-1,1)))
                a=rng.random()*2*PI;tilt=rng.uniform(-.7,.7);right=Vector((math.cos(a),0,math.sin(a)))*1.35;up=Vector((-math.sin(a)*tilt,1,math.cos(a)*tilt))*1.1
                verts=[tuple(p-right-up),tuple(p+right-up),tuple(p+right+up),tuple(p-right+up)]
                mesh_obj('Leaf spray card',verts,[(0,1,2,3)],canopy,uvs=[(0,0),(1,0),(1,1),(0,1)])
    elif key in ['tree_palm','tree_pandanus']:
        h=7 if key=='tree_palm' else 3.7
        tube('Palm trunk',(0,0,0),(.3,h,0),.19,bark,r2=.12)
        if key=='tree_pandanus':
            for j in range(7):
                a=j/7*2*PI;tube('Prop root',(.13,1.3,0),(math.sin(a)*.7,0,math.cos(a)*.7),.069,bark,r2=.033)
        for j in range(18):
            a=j*2.399;dx,dz=math.sin(a),math.cos(a);length=2.3+rng.random()*.9
            for k in range(7):
                t=k/7;tn=(k+1)/7;y=h+math.sin(t*PI)*.7-t*t*.8;yn=h+math.sin(tn*PI)*.7-tn*tn*.8;w=math.sin((t+.06)*PI)*(.16 if key=='tree_pandanus' else .3)
                p=(.3+dx*length*t,y,dz*length*t);q=(.3+dx*length*tn,yn,dz*length*tn)
                fin('Frond',[(p[0]-dz*w,p[1],p[2]+dx*w),q,(p[0]+dz*w,p[1]-.035,p[2]-dx*w)],leaf if j%3 else leaf2,None)
    elif key in ['reeds','grass','shrub']:
        for j in range(34 if key=='shrub' else 16):
            x=rng.uniform(-.4,.4);z=rng.uniform(-.4,.4);h=rng.uniform(.4,1.4) if key!='grass' else rng.uniform(.16,.55)
            if key=='reeds':tube('Reed stem',(x,0,z),(x+.04,h,z),.009,leaf,vertices=6);tube('Seed head',(x+.04,h-.11,z),(x+.04,h+.035,z),.022,seed,vertices=6)
            w=.07 if key=='shrub' else .025
            fin('Leaf blade',[(x-w,0,z),(x+.23,h,z+.1),(x+w,0,z)],leaf if j%2 else leaf2,None)
    save_asset(key,'vegetation')

def scenery(key):
    reset();mud=material('Alluvial earth',(.39,.32,.20),1,0,'noise');dry=material('Dry bank',(.47,.43,.29),1,0,'noise');road=material('Worn concrete',(.37,.38,.31),.95,0,'noise');timber=material('Grey timber',(.37,.33,.23),.96,0,'bark');metal=material('Rail metal',(.45,.48,.42),.45,.55);cream=material('Weathered white',(.73,.71,.56),.88);dark=material('Marker black',(.06,.075,.055),.9);yellow=material('Flood gauge yellow',(.75,.56,.12),.87)
    height=lambda x:.5+max(0,min(1,(abs(x)-16)/4))*.7
    if key=='terrain':
        for side in [-1,1]:
            verts=[];faces=[];nx,nz=40,100
            for j in range(nz+1):
                z=-230+j*460/nz
                for i in range(nx+1):
                    d=i*155/nx;x=side*(18+d);ext=max(0,min(1,(d-22)/20));y=1.2+max(0,d-22)*.04+math.sin(z*.09+d*.23)*.35*ext
                    if abs(z)<4:y=height(x)-.025
                    verts.append((x,y,z))
                    if i and j:
                        k=j*(nx+1)+i;f=(k-nx-2,k-nx-1,k,k-1);faces.append(f if side<0 else tuple(reversed(f)))
            mesh_obj('West bank' if side<0 else 'East bank',verts,faces,dry)
            cube('Exposed bank',(side*18,-1.4,0),(.07,5.2,460),mud,bevel=0)
        cube('Riverbed',(0,-4.07,0),(36,.12,460),mud,bevel=0)
        rng=random.Random(901)
        for i in range(18):uvball('Distant ridge',((1 if i%2 else -1)*(230+rng.random()*100),-8,(rng.random()-.5)*650),(40+rng.random()*30,13+rng.random()*10,40+rng.random()*35),dry,segments=12)
    elif key=='crossing':
        cube('Causeway slab',(0,.07,0),(32,.86,6),road,bevel=.025)
        for s in [-1,1]:
            x1,x2=sorted([s*16,s*20]);verts=[(x,-.36,z) for x in [x1,x2] for z in [-3,3]]+[(x,height(x),z) for x in [x1,x2] for z in [-3,3]]
            mesh_obj('Sloped approach',verts,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],road,smooth=False)
            cube('Road approach',(s*57.5,1.19,0),(75,.035,5.62),road,bevel=0)
        for x in range(-16,17,4):cube('Expansion joint',(x,.513,0),(.02,.011,5.86),dark,bevel=0)
        for z in [-2.93,2.93]:cube('Causeway lip',(0,.525,z),(31.8,.05,.13),cream,bevel=.012)
        for z in [-3.22,3.22]:
            for i in range(9):
                x=-23+i*5.8;h=height(x)
                cube('Guidepost',(x,h+.58,z),(.12,1.22,.11),cream,bevel=.012);cube('Guidepost band',(x,h+.94,z),(.128,.29,.12),dark,bevel=.006)
                cube('Reflector',(x,h+1.015,z+(.066 if z>0 else -.066)),(.077,.095,.014),yellow,bevel=.004)
        for x in [-18.3,18.3]:
            cube('Depth gauge',(x,2.25,-3.5),(.32,2.9,.08),yellow,bevel=.008)
            for j in range(12):cube('Gauge tick',(x+.06,1+j*.23,-3.449),(.28 if j%4==0 else .13,.026,.014),dark,bevel=0)
        data=json.loads((SOURCE/'world-input.json').read_text())
        for r in data['rocks']:
            coords=r['vertices'];verts=[(coords[i]+r['x'],coords[i+1]+r['y'],coords[i+2]+r['z']) for i in range(0,len(coords),3)]
            d=bpy.data.meshes.new('Collision matched rock');d.from_pydata([V(p) for p in verts],[],[]);o=bpy.data.objects.new('Rock barrier',d);bpy.context.collection.objects.link(o)
            bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.convex_hull();bpy.ops.object.mode_set(mode='OBJECT');finish(o,'Rock barrier',mud,smooth=False)
    elif key=='lookout':
        for z in [-17,-31,-44]:
            x=-32
            for j in range(22):cube('Deck board',(x-2.65+j*.25,1.2,z),(.235,.15,4.8),timber,bevel=.008)
            for zz in [z-2.35,z+2.35]:
                for xx in [x-2.7,x,x+2.7]:tube('Deck post',(xx,1.2,zz),(xx,2.35,zz),.045,metal)
                for y in [1.6,2.3]:tube('Deck rail',(x-2.7,y,zz),(x+2.7,y,zz),.033,metal)
            for zz in [z-1.6,z-.8,z,z+.8,z+1.6]:tube('Front picket',(x+2.7,1.3,zz),(x+2.7,2.3,zz),.02,metal)
            tube('Front top rail',(x+2.7,2.3,z-2.35),(x+2.7,2.3,z+2.35),.04,metal)
        # Path sits flush with the playable bank; no invisible elevated floor.
        cube('Link path',(-35,1.195,-30),(1.1,.025,33),road,bevel=0)
    elif key=='supply_stall':
        # Local origin is the existing esky. Stall behind it leaves the front clear.
        for x in [-1.7,1.7]:
            for z in [-2.6,-.8]:tube('Canopy posts',(x,0,z),(x,2.65,z),.055,timber)
        for j in range(24):
            z=-2.85+j*.10;cube('Corrugated canopy',(0,2.7+(j%2)*.017,z),(4,.044,.12),metal,bevel=.016)
        cube('Counter',(0,.9,-1.85),(3.2,.13,.7),timber)
        for x in [-1.3,1.3]:cube('Counter leg',(x,.42,-1.85),(.13,.84,.53),timber)
        for y in [.28,.62,1.35]:cube('Supply shelf',(0,y,-2.35),(2.8,.065,.32),timber)
        for y in [.34,1.25]:cube('Rod rack',(1.44,y,-1.36),(.31,.066,1),timber)
    elif key=='camp_details':
        rng=random.Random(632)
        for i in range(120):
            x=(1 if i%2 else -1)*(20+rng.random()*13);z=(rng.random()-.5)*140
            if abs(z)<6:continue
            r=.05+rng.random()*.14;uvball('Small bank stone',(x,-.01,z),(r*1.3,r*.4,r),mud,segments=8)
        for x,z in [(-27.3,10),(27.3,-10)]:
            for s in [-1,1]:
                tube('Chair frame',(x+s*.29,0,z-.3),(x+s*.29,.65,z+.3),.023,metal)
                tube('Chair cross',(x+s*.29,0,z+.3),(x+s*.29,.9,z-.3),.023,metal)
            cube('Canvas seat',(x,.45,z),(.61,.035,.5),dark)
            cube('Canvas back',(x,.76,z-.29),(.61,.43,.035),dark)
        for x,z in [(-20,21),(20,-26),(-19,-37)]:
            tube('Driftwood trunk',(x,.1,z-3),(x+.1,.5,z+2.7),.26,timber,r2=.13)
            tube('Broken limb',(x,.35,z),(x+1.4,1,z+.8),.1,timber,r2=.02)
        for x,z in [(-40,-22),(-40,-36)]:
            cube('Picnic tabletop',(x,.78,z),(2,.1,.8),timber)
            for s in [-1,1]:
                cube('Picnic bench',(x,.44,z+s*.7),(2,.08,.3),timber)
                for xx in [x-.7,x+.7]:cube('Picnic leg',(xx,.37,z+s*.3),(.1,.74,.1),metal)
    save_asset(key,'scenery')

def main():
    only=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    tasks=[]
    for key,kind in [('fish_barra','barra'),('fish_mullet','mullet'),('fish_trophy','trophy'),('fish_jack','jack'),('fish_threadfin','threadfin')]:tasks.append((key,lambda k=key,t=kind:fish(k,t)))
    for i,key in enumerate(['croc_olive','croc_dark','croc_scarred']):tasks.append((key,lambda k=key,v=i:croc(k,v)))
    for i,key in enumerate(['angler_bush','angler_sport','tourist']):tasks.append((key,lambda k=key,v=i:human(k,v)))
    for i,key in enumerate(['rod_spin','rod_baitcaster','rod_estuary']):tasks.append((key,lambda k=key,v=i:rod(k,v)))
    for key in ['esky','thong','spear','can','repellent','bait_tub','bucket','power_reel','tackle_box','float','lure','chum','turbo','hand_right','hand_left']:tasks.append((key,lambda k=key:prop(k)))
    for key in ['tree_paperbark','tree_palm','tree_pandanus','reeds','grass','shrub']:tasks.append((key,lambda k=key:vegetation(k)))
    for key in ['terrain','crossing','lookout','supply_stall','camp_details']:tasks.append((key,lambda k=key:scenery(k)))
    for key,fn in tasks:
        if not only or key in only:fn()
    previous=json.loads((OUT/'manifest.json').read_text())['assets'] if (OUT/'manifest.json').exists() else []
    current={a['id']:a for a in previous};current.update({a['id']:a for a in MANIFEST})
    result={'version':'2026-09-06.1','generator':'Blender '+bpy.app.version_string,'coordinates':'metres, Y up, forward -Z','license':'Original project assets; no third-party model content','assets':list(current.values())}
    (OUT/'manifest.json').write_text(json.dumps(result,indent=2))
    print('BUILD_COMPLETE',len(MANIFEST),flush=True)

main()
