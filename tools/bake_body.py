import os,sys,math
import bpy, addon_utils, numpy as np
from mathutils import Matrix, Vector, Quaternion
from scipy.optimize import minimize
from scipy.spatial.transform import Rotation
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
from bl_ext.user_default.mpfb.services.locationservice import LocationService as L
D=L.get_user_data(); out,name,skin=sys.argv[1:4]; body=dict(gender=1.,age=.5,muscle=1.,weight=.68,height=.72,proportions=.9,race={'asian':0.,'caucasian':1. if 'cauc' in skin else 0.,'african':0. if 'cauc' in skin else 1.})
bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
macro=T.get_default_macro_info_dict(); macro.update({k:v for k,v in body.items() if k in macro}); me=H.create_human(mask_helpers=True,detailed_helpers=True,extra_vertex_groups=True,feet_on_ground=True,scale=.1,macro_detail_dict=macro)
rig=H.add_builtin_rig(me,'game_engine',import_weights=True)
H.set_character_skin(os.path.join(D,'skins',skin,skin+'.mhmat'),me,skin_type='GAMEENGINE',material_instances=False)
f=lambda p:next(os.path.join(D,p,x) for x in sorted(os.listdir(os.path.join(D,p))) if x.endswith('.mhclo'))
extra={}
for k,p,t in [('eyes','eyes/low-poly','Eyes'),('brows','eyebrows/eyebrow010','Eyebrows'),('hair','hair/short02','Hair'),('shoes','clothes/shoes04','Clothes')]:
    if not os.path.isdir(os.path.join(D,p)): print('missing',p,os.listdir(os.path.join(D,p.split('/')[0]))); continue
    before=set(bpy.data.objects); H.add_mhclo_asset(f(p),me,asset_type=t,subdiv_levels=0,material_type='GAMEENGINE'); extra[k]=[o for o in bpy.data.objects if o not in before and o.type=='MESH'][0]
bpy.context.view_layer.update()
print('LOC',rig.location,me.location,[(k.name,round(k.value,2)) for k in me.data.shape_keys.key_blocks],min(v.co.z for v in me.data.vertices),me.data.vertices[0].co); print('RIG',rig.matrix_world,me.matrix_world,me.parent,rig.parent,[ (m.type,m.name) for m in me.modifiers], me.data.shape_keys and len(me.data.shape_keys.key_blocks)); print([(b.name,b.use_connect,b.inherit_scale) for b in rig.data.bones if 'index' in b.name])
# curl the fingers around a handle
cur={'index':(62,78,48),'middle':(66,80,50),'ring':(70,80,50),'pinky':(74,78,48)}
for s in 'lr':
    for n,a in cur.items():
        for i,g in enumerate(a):
            pb=rig.pose.bones.get(f'{n}_0{i+1}_{s}'); 
            if pb is None: print('no',n,i); continue
            pb.rotation_mode='QUATERNION'
bpy.context.view_layer.update(); W=rig.matrix_world
def turn(pb,axis,deg):
    M=W@pb.matrix; h=M.translation.copy(); R=Matrix.Translation(h)@Matrix.Rotation(math.radians(deg),4,axis)@Matrix.Translation(-h); pb.matrix=W.inverted()@R@M; bpy.context.view_layer.update()
info={}
for s in 'lr':
    P=lambda n:W@rig.pose.bones[n+'_'+s].head; hand=P('hand'); mid=P('middle_01'); idx=P('index_01'); pin=P('pinky_01'); along=(mid-hand).normalized(); across=(idx-pin).normalized(); across=(across-along*across.dot(along)).normalized(); palm=along.cross(across)*(1 if s=='l' else -1)
    # the palm side is where the thumb leans
    th=P('thumb_02')-P('thumb_01'); 
    axis=across; sign=1 if (Matrix.Rotation(.3,3,axis)@along).dot(palm)>0 else -1
    if '-' in ''.join(sys.argv[4:5]): sign=-sign
    for n,a in cur.items():
        for i,g in enumerate(a): turn(rig.pose.bones[f'{n}_0{i+1}_{s}'],axis,sign*g)
    P2=lambda n:W@rig.pose.bones[n+'_'+s].head; tips=[W@rig.pose.bones[f'{n}_03_{s}'].tail for n in cur]; mids=[P2(f'{n}_02') for n in cur]; roots=[P2(f'{n}_01') for n in cur]
    c=sum([ (a+b+d)/3 for a,b,d in zip(tips,mids,roots)],Vector())/4; info[s]=dict(grip=list(c),axis=list(across),along=list(along),palm=list(palm))
    # the thumb closes over the fingers from the other side of the handle, as in a real fist
    A=lambda v:np.array(v,float); J=[A(P('thumb_01')),A(P('thumb_02')),A(P('thumb_03')),A(W@rig.pose.bones['thumb_03_'+s].tail)]; g,ax,al,pa=A(c),A(across),A(along),A(palm); bones=[(A(P2(f'{n}_0{i}')),A(W@rig.pose.bones[f'{n}_0{i}_{s}'].tail)) for n in ('index','middle') for i in (1,2,3)]
    if ((A(mids[0])+A(mids[1]))/2-A(roots[0]))@pa<0: pa=-pa
    knuckle=(A(P2('index_02'))+A(P2('middle_02')))/2; goal=g+al*.010+ax*.034+pa*.046
    def fk(x):
        R1=Rotation.from_rotvec(x[:3]); R2=R1*Rotation.from_rotvec(x[3:6]); R3=R2*Rotation.from_rotvec(x[6:9]); b=J[0]+R1.apply(J[1]-J[0]); e=b+R2.apply(J[2]-J[1]); return [J[0],b,e,e+R3.apply(J[3]-J[2])],(R1,R2,R3)
    def near(p,a,b): t=np.clip((p-a)@(b-a)/((b-a)@(b-a)),0,1); return np.linalg.norm(p-a-(b-a)*t)
    def cost(x):
        Q,_=fk(x); pts=[Q[1]*(1-t)+Q[2]*t for t in (.3,.6,1)]+[Q[2]*(1-t)+Q[3]*t for t in (.35,.7,1)]; e=((Q[3]-goal)**2).sum()*4e4; e+=sum(max(0,.021-near(p,a,b))**2 for p in pts for a,b in bones)*6e4
        for p in pts: r=p-g; r=r-ax*(r@ax); e+=max(0,.029-np.linalg.norm(r))**2*6e4
        return e+.25*(x[:3]@x[:3])+.12*(x[3:6]@x[3:6])+.12*(x[6:9]@x[6:9])+3*max(0,np.linalg.norm(x[3:6])-1.1)**2+3*max(0,np.linalg.norm(x[6:9])-1.2)**2
    rs=np.random.default_rng(1); best=min((minimize(cost,rs.normal(0,.35,9),method='L-BFGS-B') for _ in range(24)),key=lambda r:r.fun); Q,R=fk(best.x); loc=lambda p:np.round(np.array([(p-g)@al,(p-g)@ax,(p-g)@pa])*1000); print('THUMB',s,round(best.fun,3),[loc(q).tolist() for q in Q],'goal',loc(goal),'fingers',[loc(a).tolist() for a,_ in bones],np.round(best.x,2))
    M0=[(W@rig.pose.bones[f'thumb_0{i}_{s}'].matrix).copy() for i in (1,2,3)]
    for i in range(3): r=Matrix(R[i].as_matrix().tolist()).to_4x4(); m=r@Matrix.Translation(-Vector(J[i]))@M0[i]; rig.pose.bones[f'thumb_0{i+1}_{s}'].matrix=W.inverted()@Matrix.Translation(Vector(Q[i]))@m; bpy.context.view_layer.update()
bpy.context.view_layer.update(); print(info)
print('POSE',[(n,[round(x,3) for x in (W@rig.pose.bones[n].head)]) for n in ('hand_l','index_01_l','index_02_l','index_03_l','thumb_03_l')])
def dump(o):
    dg=bpy.context.evaluated_depsgraph_get(); m=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); M=np.array(o.matrix_world); n=len(m.vertices); co=np.empty(n*3); m.vertices.foreach_get('co',co); co=co.reshape(-1,3)@M[:3,:3].T+M[:3,3]
    m.calc_loop_triangles(); nl=len(m.loops); vi=np.empty(nl,np.int32); m.loops.foreach_get('vertex_index',vi); uv=np.zeros(nl*2); m.uv_layers.active.uv.foreach_get('vector',uv); t=np.empty(len(m.loop_triangles)*3,np.int32); m.loop_triangles.foreach_get('loops',t); names=[g.name for g in o.vertex_groups]; X=np.zeros((n,len(names)),np.float32)
    for v in m.vertices:
        for g in v.groups: X[v.index,g.group]=g.weight
    return dict(co=np.stack([co[:,0],co[:,2],-co[:,1]],-1),vi=vi,uv=uv.reshape(-1,2),tri=t.reshape(-1,3),names=np.array(names),w=X)
save={}
for k,o in [('body',me)]+list(extra.items()):
    for q,v in dump(o).items(): save[k+'_'+q]=v
    imgs=[n.image for s in o.data.materials if s for n in s.node_tree.nodes if n.type=='TEX_IMAGE' and n.image]; print(k,len(save[k+'_co']),len(save[k+'_tri']),[bpy.path.abspath(i.filepath) for i in imgs]); save[k+'_img']=np.array([bpy.path.abspath(i.filepath) for i in imgs])
yup=lambda v:[v[0],v[2],-v[1]]
save['bones']=np.array([b.name for b in rig.data.bones]); save['parents']=np.array([b.parent.name if b.parent else '' for b in rig.data.bones]); save['heads']=np.array([yup(W@b.head_local) for b in rig.data.bones]); save['tails']=np.array([yup(W@b.tail_local) for b in rig.data.bones])
for s in 'lr':
    for q,v in info[s].items(): save[f'{q}_{s}']=np.array(yup(v))
np.savez(f'{out}/{name}.npz',**save)
