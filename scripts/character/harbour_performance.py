"""Blender background authoring, in metres. Read the existing game's joint
frames and the four CMU source takes. Create an animation-only armature
and editable actions. The game reads local quaternion tracks, no mesh data.
"""
import bpy
import math, json, re, struct, base64
from pathlib import Path
from math import sin,cos,pi,radians,atan2,sqrt
from mathutils import Matrix,Vector as V, Quaternion as Q,Euler
root=Path(__file__).resolve().parents[2]
takes=root/'source/motion/cmu-02-harbour'
dest=root/'art/harbour/performance-01'
dest.mkdir(parents=True,exist_ok=True)
def clamp(x,a=0,b=1): return max(a,min(b,x))
def lerp(a,b,w):return a+(b-a)*w
def unit(v):return V(v).normalized()
def rx(a):return Q((1,0,0),a)
def ry(a):return Q((0,1,0),a)
def rz(a):return Q((0,0,1),a)
def xyz(x=0,y=0,z=0):return ry(y)@rx(x)@rz(z)
def rot(degrees):return Euler([radians(x) for x in degrees],'XYZ').to_quaternion()
def smooth(t):
    t=clamp(t)
    return t*t*(3-2*t)
def bell(t,m,w):return math.exp(-((t-m)/w)**2)
def into(source):
    x,y,z,w=source
    return Q((w,x,y,z)).normalized()
# Read the original bind hierarchy, including the rig's parent conversion
# matrices. Do not use imported Blender display bone rolls as game axes.
with (root/'public/assets/character/doom.glb').open('rb') as f:
    f.seek(12)
    length=struct.unpack('<I',f.read(4))[0]
    f.read(4)
    glb=json.loads(f.read(length))
nodes=glb['nodes']
parent={child:i for i,n in enumerate(nodes) for child in n.get('children',[])}
def local(n):
    if 'matrix' in n:
        a=n['matrix']
        return Matrix([a[k:k+4] for k in range(0,16,4)]).transposed()
    return Matrix.LocRotScale(V(n.get('translation',[0]*3)),into(n.get('rotation',[0,0,0,1])),V(n.get('scale',[1]*3)))
bindcache={}
def world(i):
    if i not in bindcache:
        bindcache[i]=(world(parent[i]) if i in parent else Matrix.Identity(4))@local(nodes[i])
    return bindcache[i]
bones=['Hips','Spine','Spine1','Spine2','Neck','Head']
sides=[('Left','l',1),('Right','r',-1)]
for name,_,_ in sides:
    bones.extend(name+k for k in ('Shoulder','Arm','ForeArm','Hand','UpLeg','Leg','Foot'))
index={m[1]:i for i,n in enumerate(nodes) if (m:=re.match(r'mixamorig:?([A-Za-z0-9]+)_',n.get('name','')))}
bind={k:world(i).to_quaternion().normalized() for k,i in index.items()}
pos={k:world(i).translation for k,i in index.items()}
byid={index[k]:k for k in bones}
parents={}
for k in bones:
    p=parent[index[k]]
    while p not in byid and p in parent:p=parent[p]
    parents[k]=byid.get(p)
rootQ=world(parent[index['Hips']]).to_quaternion().normalized()
base={k:local(nodes[index[k]]).to_quaternion().normalized() for k in bones}
# A proxy for authoring only. Local GLB joint frames are retained even if
# the endpoint is off-axis. The Blender object supplies the Y-up conversion.
scene=bpy.data.scenes.new('Harbour | motion only')
bpy.context.window.scene=scene
scene.unit_settings.system='METRIC'
scene.render.fps=30
data=bpy.data.armatures.new('Harbour motion controls')
proxy=bpy.data.objects.new('Harbour | supplied joint axes',data)
scene.collection.objects.link(proxy)
proxy.rotation_euler.x=pi/2
bpy.context.view_layer.objects.active=proxy
proxy.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for k in bones:
    b=data.edit_bones.new(k)
    length=next(((pos[c]-pos[k]).length for c in bones if parents[c]==k),.136)
    b.head=pos[k];b.tail=b.head+V((0,max(.05,length),0))
    b.matrix=Matrix.Translation(pos[k])@bind[k].to_matrix().to_4x4()
    if parents[k]:b.parent=data.edit_bones[parents[k]]
    b.use_connect=False
bpy.ops.object.mode_set(mode='OBJECT')
data.display_type='OCTAHEDRAL'
proxy.animation_data_create()
# Parse Acclaim ASF once. Transfer actual segment directions, never raw
# Euler channels. Left is +X, forward is +Z in the supplied art frame.
asf=(takes/'02.asf').read_text()
axes={};vectors={};channels={};ancestors={}
for chunk in asf.split(':bonedata')[1].split(':hierarchy')[0].split('begin')[1:]:
    rows={r[0]:r[1:] for x in chunk.splitlines() if (r:=x.split())}
    key=rows['name'][0]
    axes[key]=rot(map(float,rows['axis'][:3]))
    vectors[key]=V(tuple(map(float,rows['direction'])))*float(rows['length'][0])*(.0254/.45)
    channels[key]=[('rx','ry','rz').index(c) for c in rows.get('dof',[])]
for row in asf.split(':hierarchy')[1].splitlines():
    names=row.split()
    for k in names[1:]:ancestors[k]=names[0]
def read(take):
    frames=[]
    for line in (takes/('02_%02d.amc'%take)).read_text().splitlines():
        tokens=line.split()
        if not tokens or tokens[0][0] in '#:':continue
        if tokens[0].isdigit():frames.append({})
        else:frames[-1][tokens[0]]=list(map(float,tokens[1:]))
    return frames
def capture(track):
    frames=read(track)
    # Remove travel and heading. Let the engine provide the physical path.
    p0=frames[0]['root'];p1=frames[-1]['root']
    heading=atan2(p1[0]-p0[0],p1[2]-p0[2]) if track in (1,3) else radians(p0[4])
    output=[]
    for f in frames:
        q={'root':ry(-heading)@rot(f['root'][3:])}
        pt={'root':V((0,f['root'][1]*(.0254/.45),0))}
        def path(k):
            if k in q:return
            parent=ancestors[k]
            path(parent)
            xyzs=[0.,0.,0.]
            for j,value in zip(channels[k],f.get(k,())):xyzs[j]=value
            q[k]=q[parent]@axes[k]@rot(xyzs)@axes[k].inverted()
            pt[k]=pt[parent]+q[k]@vectors[k]
        for k in vectors:path(k)
        row={'pelvis':V(q['root'].to_euler('XYZ')),'back':V(q['thorax'].to_euler('XYZ')),
             'look':V(q['head'].to_euler('XYZ')),'height':pt['root'].y}
        for s in ['l','r']:
            for k in ('humerus','radius','femur','tibia','foot'):
                row[s+k]=unit(q[s+k]@vectors[s+k])
            row[s+'heel']=pt[s+'tibia']
        output.append(row)
    return output
record={i:capture(i) for i in [1,3,4,5]}
def sample(track,t):
    rows=record[track]
    # Zero phase triangular filter. A 120 Hz footfall keeps its timing.
    t=clamp(t,0,len(rows)-1)
    mid=int(t);a=t-mid
    def at(j):return rows[max(0,min(len(rows)-1,j))]
    weights=(1,2,3,4,3,2,1)
    targets={}
    for key in rows[0]:
        v=rows[mid][key]*0
        for j,w in enumerate(weights):
            v+=lerp(at(mid+j-3)[key],at(mid+j-2)[key],a)*(w/16)
        targets[key]=v
    return targets
def aim(name,child,ray):
    # Preserve the bind roll and thus the orientation of rigid armour.
    d=unit(pos[child]-pos[name])
    return d.rotation_difference(unit(ray))@bind[name]
def localize(worlds):
    out={}
    for k in bones:
        # Factor out any fixed intermediate node on the supplied rig.
        par=parents[k]
        delta=worlds[par]@bind[par].inverted() if par else Q()
        out[k]=(base[k]@bind[k].inverted()@delta.inverted()@worlds[k]).normalized()
    return out
def torso(hip,waist,chest,head):
    # Explicit horizon in art space. The original head has a pitched rest
    # frame. Compensate across BOTH neck and head, leaving the helmet rigid.
    q={'Hips':hip,'Spine':waist,'Spine1':waist.slerp(chest,.49),'Spine2':chest,
       'Neck':chest.slerp(head,.53)@rx(.057),'Head':head}
    return q
def arms(q,name,s,upper,lower,openness,back,hand=0,roll=0):
    rib=q['Spine2']
    q[name+'Shoulder']=aim(name+'Shoulder',name+'Arm',rib@unit((s,-.108+openness,-.103+back)))
    q[name+'Arm']=aim(name+'Arm',name+'ForeArm',upper)
    q[name+'ForeArm']=aim(name+'ForeArm',name+'Hand',lower)
    q[name+'Hand']=Q(unit(lower),s*roll)@rx(hand)@q[name+'ForeArm']@base[name+'Hand']
def legs(q,name,thigh,shin,boot):
    q[name+'UpLeg']=aim(name+'UpLeg',name+'Leg',thigh)
    q[name+'Leg']=aim(name+'Leg',name+'Foot',shin)
    q[name+'Foot']=aim(name+'Foot',name+'ToeBase',boot)
def blend(a,b,w):
    return {k:a[k].slerp(b[k],clamp(w)).normalized() for k in bones}


# Register clips on left and right foot contacts instead of the first AMC
# frame. Use peak forward heel travel just before support, ignoring toes.
def contact(track,side,lo,hi):
    a=record[track]
    return max(range(lo,hi),key=lambda i:a[i][side+'heel'].z-.28*a[i][side+'heel'].y)+(3 if track==1 else 2)
contacts={
    1:(contact(1,'l',117,151),contact(1,'r',180,224),contact(1,'l',245,284)),
    3:(contact(3,'l',29,60),contact(3,'r',75,102),contact(3,'l',116,150))}
def gait_sample(track,t):
    a,b,c=contacts[track]
    u=lerp(a,b,2*t) if t<=.5 else lerp(b,c,2*t-1)
    # Cross the seam using material on either side of the capture window.
    # One contact remains one instant and both ends share a tangent.
    half=6 if track==3 else 10
    if u-a<half or c-u<half:
        offset=u-a if u-a<half else u-c
        lead=sample(track,c+offset);follow=sample(track,a+offset)
        coef=smooth(.5+.5*offset/half)
        return {k:lerp(lead[k],follow[k],coef) for k in lead}
    return sample(track,u)
def average(rows,key):
    return sum((d[key] for d in rows),rows[0][key]*0)/len(rows)
def gait(track,n):
    run=track==3
    poses=[gait_sample(track,k/n) for k in range(n)]
    mean={k:average(poses,k) for k in poses[0]}
    def cycle(j):
        t=j/n;u=2*pi*t
        p=poses[j]
        hip=p['pelvis']-mean['pelvis']
        thor=p['back']-mean['back']
        look=p['look']-mean['look']
        hp=xyz((.078 if run else .018)+hip.x*.54,clamp(hip.y,-.21,.21)*.84,hip.z*.82)
        cb=xyz((.191 if run else .029)+thor.x*.61,clamp(thor.y,-.247,.247)*.91,
             clamp(thor.z*.73,-.127,.127))
        hd=xyz(-.021+clamp(look.x*.29,-.046,.046),clamp(look.y*.48,-.091,.091),look.z*.34)
        q=torso(hp,hp.slerp(cb,.36),cb,hd)
        for name,short,s in sides:
            # Use actual capture vectors in the calibrated travel frame.
            # Shoulder plates and gauntlets need clearance beside the chest.
            hum=p[short+'humerus'];rad=p[short+'radius']
            humSwing=hum.z-mean[short+'humerus'].z
            elbowSwing=rad.z-mean[short+'radius'].z
            h=clamp(humSwing*(1.06 if run else 1.1)-(.149 if run else .048),-.83,.689)
            a=unit((s*max(.235,min(.49,s*hum.x)), -sqrt(max(.14,1-h*h)),h))
            # Recover elbow angle from the capture, remove noisy hand twists.
            elbow=clamp(unit(hum).angle(unit(rad)),.83 if run else .191,1.864 if run else .902)
            alpha=atan2(a.z,-a.y)+elbow
            lower=unit((clamp(rad.x,-.25,.25)*.63+s*.027,-cos(alpha),sin(alpha)))
            arms(q,name,s,a,lower,.038*cos(u*s+.14)*s,-.12*h,-.036,.034*s)
            fem=p[short+'femur'];shin=p[short+'tibia'];foot=p[short+'foot']
            # Keep lateral swing within the coat, but retain heel recovery,
            # knee drive and asymmetry of the two captured steps.
            legs(q,name,(s*.042+clamp(fem.x,-.21,.21)*.55,fem.y,fem.z),
                 (s*.016+shin.x*.42,shin.y,shin.z),(s*.106,min(-.14,foot.y-.21),max(.094,foot.z)))
        return localize(q)
    result=[cycle(i) for i in range(n)]
    heights=[clamp((p['height']-mean['height'])*(.77 if run else .9),-.069,.061) for p in poses]
    return result+[result[0]],heights+[heights[0]]

# Authored neutral poses use a true horizon. Use the quiet tail of the
# balance recovery to add small irregular changes of hip and chest load.
neutral_record=sample(4,398)
def ground(t,mode='Idle',sign=0):
    p=2*pi*t
    breath=sin(2*p)+.21*sin(4*p-.46)
    shift=sin(p-.42)
    if mode!='Idle':
        shift=0;breath=0
    calm=sample(4,393-54*cos(p))
    micro=calm['pelvis']-neutral_record['pelvis']
    # Simultaneous readouts because the player can turn into a hard stop.
    start=bell(t,.37,.279) if mode=='Start' else 0
    stop=bell(t,.276,.23)-.31*bell(t,.739,.214) if mode=='Stop' else 0
    pivot=sign*(.85+.15*cos(p)) if mode=='Pivot' else 0
    combat=mode=='Guard'
    impact=mode=='Touchdown'
    release=mode=='CastReturn'
    settled=bell(t,.271,.21) if impact else 0
    strike=sample(5,lerp(91,172,t) if release else 108+19*sin(p)) if (combat or release) else None
    power=(1-smooth(t)) if release else (1 if combat else 0)
    swing=(strike['back'].y-sample(5,166)['back'].y)*power if strike else 0
    bounce=bell(t,.69,.212) if impact else 0
    base=.023+.017*breath+.009*micro.x+.154*start-.141*stop+.224*settled-.053*bounce
    yaw=.029*shift+.168*pivot+clamp(.47*swing,-.23,.23)+.081*power
    tilt=.032*shift-.095*pivot+.021*start-.046*settled
    hp=xyz(.014+.41*base,.036*shift-.071*pivot,.038*shift+.011*micro.z)
    rb=xyz(base+.087*power,yaw,tilt)
    q=torso(hp,hp.slerp(rb,.36),rb,xyz(-.026+.009*breath+.063*settled,.061*sin(p+.57)*(mode=='Idle')+.293*pivot,.014*shift-.027*pivot))
    crouch=settled*.43+.17*start+.176*stop+.139*power
    if impact:
        # Position inside CMU's two-foot landing and weight recovery.
        frame=sample(4,lerp(177,273,t))
    for name,short,s in sides:
        leg=[s*(.095+.058*power),-1,.11+crouch+s*(.068*shift+.081*pivot)]
        shin=[s*.021,-1,-.121-crouch*.86]
        upper=unit((s*(.344+.028*breath+.16*stop+.234*settled),-1,
              -.122-.041*breath+.095*s*shift-.197*start*s+.308*stop-.193*settled-.19*pivot*s))
        lower=unit((s*.049,-1,.304+.064*breath+.139*s*shift+.381*start+.317*stop+.577*settled))
        if impact:
            leg=unit(leg).lerp(frame[short+'femur'],.51*settled)
            shin=unit(shin).lerp(frame[short+'tibia'],.46*settled)
            upper=upper.lerp(frame[short+'humerus'],.39*settled)
            lower=lower.lerp(frame[short+'radius'],.37*settled)
        if strike:
            # A restrained recovery and a guard, not a gameplay punch.
            upper=upper.lerp(unit((s*.48,-.862,.39 if s<0 else -.17)).lerp(
                strike[short+'humerus'],.38),power)
            lower=lower.lerp(unit((-s*.171,.153 if s<0 else -.239,.87)).lerp(
                strike[short+'radius'],.37),power)
        arms(q,name,s,upper,lower,.031*breath+.066*settled+.031*power,-.071*start*s-.071*power*s,-.071*power,.047*power)
        legs(q,name,leg,shin,(s*.118,-.764,1))
    return localize(q)

# Independent airborne designs. Angles below are relative to the game art
# frame. Existing response pitch and banking rotate the entire frame once.
# Aiming the head in the opposite direction keeps the face on the horizon.
# chest, chin, torso turn, hip pitch, arm sweep, width, lower sweep,
# lower spread, wrist pitch, thigh swing, shin swing, ankle point, stagger
airposes={
 'Hover':(-.052,-.054,-.057,.008,-.148,.417,.071,.212,.437,.043,-.216,1.04,.178),
 'Accelerate':(.214,-.581,.078,.18,-.464,.257,-.373,.112,.087,-.146,-.348,1.326,.203),
 'Cruise':(.261,-.67,.016,.205,-.286,.198,-.198,.069,-.023,-.163,-.239,1.389,.047),
 'Boost':(.377,-.778,.01,.321,-.46,.132,-.353,.061,-.079,-.292,-.362,1.467,.023),
 'Climb':(-.095,-.321,-.079,.012,-.32,.252,-.186,.169,.311,-.178,-.226,1.398,.107),
 'Dive':(.326,-.488,.08,.261,-.636,.318,-.313,.244,.059,-.18,-.356,1.314,.138),
 'Brake':(-.287,-.266,.114,-.232,.254,.743,.858,.491,.59,.624,-.187,.64,.162),
 'Drop':(.106,.176,-.081,.022,.243,.777,.36,.553,.244,.319,-.43,.488,.238),
 'LeftBank':(.203,-.553,.182,.146,-.172,.393,-.042,.233,.23,-.124,-.26,1.243,.101),
 'RightBank':(.203,-.553,-.182,.146,-.172,.393,-.042,.233,.23,-.124,-.26,1.243,.101)
}
def flight(t,name):
    u=2*pi*t
    a,b,y,pitch,sweep,span,reach,elbow,hand,thigh,shin,toe,lead=airposes[name]
    bank=1 if name=='LeftBank' else -1 if name=='RightBank' else 0
    w=1 if name=='Hover' else .54 if name=='Brake' else .24
    phase=sin(u)*w;lag=sin(u-.91)*w
    hp=xyz(pitch+.007*phase,-.33*y+.023*lag,-bank*.081+.027*lag)
    chest=xyz(a-.026*phase,y+.033*lag,-.102*bank+.021*phase)
    q=torso(hp,hp.slerp(chest,.43),chest,xyz(b+.014*lag,.201*bank+.043*lag,.189*bank))
    for label,short,s in sides:
        wave=sin(u-.41*s)*w
        outer=s*bank
        # The outside arm opens to arrest roll while the inside elbow
        # recovers aft. Palm cant follows later than shoulder thrust.
        fore=sweep+.202*outer+s*.047*w+.04*lag
        radius=reach+.32*outer+.071*wave
        upper=unit((s*(span+.21*outer+.039*phase),-cos(fore),sin(fore)))
        lower=unit((s*(elbow+.153*outer+.041*wave),-cos(radius),sin(radius)))
        arms(q,label,s,upper,lower,-.032+.042*lag+.081*outer,-.143*fore,
             hand+.079*lag+.103*outer,.193+.102*outer+.042*phase)
        # Stagger one boot in hover. Trail both legs in a fast line and
        # bring the heels forward before the chest returns to vertical.
        hip=thigh+s*lead+.039*wave-.08*outer
        calf=shin-.65*s*lead+.044*lag-.105*outer
        foot=toe+.067*s*lead+.041*wave
        legs(q,label,(s*(.094+.043*w)+.067*bank,-cos(hip),sin(hip)),
          (s*.026+.087*bank,-cos(calf),sin(calf)),(s*.064,-sin(foot),cos(foot)))
    return localize(q)

def lift_off(t):
    # Register the weight change to the CMU 02_04 crouch / extension, then
    # unwind into sustained lift. No ballistic root trajectory is exported.
    u=lerp(53,137,smooth(t/.81))
    p=sample(4,u)
    compress=bell(t,.169,.135);push=bell(t,.432,.177)
    pose=torso(xyz(.14*compress-.072*push),xyz(.22*compress-.085*push),
         xyz(.286*compress-.133*push,-.086*push,.035*compress),xyz(-.066-.218*push))
    for name,short,s in sides:
        thigh=unit((s*.13,-1,.305*compress-.127*push)).lerp(p[short+'femur'],.61*compress+.258*push)
        shin=unit((s*.035,-1,-.336*compress-.106)).lerp(p[short+'tibia'],.62*compress+.302*push)
        legs(pose,name,thigh,shin,(s*.084,-.711-1.39*push,.76-.418*push))
        a=unit((s*(.423+.302*compress),-1,-.128-.247*push))
        b=unit((s*.122,-1,.611*compress-.269*push))
        arms(pose,name,s,a.lerp(p[short+'humerus'],compress*.302),b.lerp(p[short+'radius'],compress*.285),
             .081*compress-.089*push,.071*push,.523*push,.128)
    return blend(localize(pose),flight(.108,'Hover'),smooth((t-.548)/.452))

# Tidy retarget noise in quaternion space, never on the four components
# independently. Loop neighbours also participate in the shoulder cleanup.
def cleanup(frames,repeat):
    data=frames[:-1] if repeat else frames
    out=[]
    for i,frame in enumerate(data):
        if not repeat and i in (0,len(data)-1):
            out.append(frame);continue
        prev,nxt=data[i-1],data[(i+1)%len(data)]
        filtered={}
        for k,q in frame.items():
            keep=.43 if k.endswith(('Hand','Shoulder')) or k in ('Head','Neck') else .248
            filtered[k]=q.slerp(prev[k].slerp(nxt[k],.5),keep).normalized()
        out.append(filtered)
    if repeat:out.append(out[0])
    return out
packet={'joints':bones,'clips':{}}
def add(title,duration,frames,repeat=False,heights=None):
    clean=cleanup(frames,repeat)
    # Blender animation channels are relative to the proxy's rest, whereas
    # glTF local rotations already include the rest orientation.
    proxy.animation_data.action=None
    raw=[];prior={};previous={}
    for j,frame in enumerate(clean):
        time=1+duration*30*j/(len(clean)-1)
        for k in bones:
            local_q=frame[k].copy()
            if k in prior and local_q.dot(prior[k])<0:local_q.negate()
            prior[k]=local_q
            pb=proxy.pose.bones[k]
            pb.rotation_mode='QUATERNION'
            delta=base[k].inverted()@local_q
            if k in previous and delta.dot(previous[k])<0:delta.negate()
            previous[k]=delta
            pb.rotation_quaternion=delta
            pb.keyframe_insert(data_path='rotation_quaternion',frame=time,group=k)
            raw.extend(round(clamp(v,-1,1)*32767) for v in (local_q.x,local_q.y,local_q.z,local_q.w))
    action=proxy.animation_data.action
    action.name='Harbour / '+title
    action.use_fake_user=True
    action['seconds']=duration
    action['loop']=repeat
    # Linear quaternion keys correspond to the runtime short-arc samples.
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    for pt in fc.keyframe_points:pt.interpolation='LINEAR'
    packed=base64.b64encode(struct.pack('<%dh'%len(raw),*raw)).decode('ascii')
    packet['clips'][title]={'duration':duration,'loop':repeat,'samples':len(clean),
        'quaternions':packed,'height':[round(v,5) for v in heights] if heights else []}

def bake(title,duration,count,fn,repeat=True):
    add(title,duration,[fn(i/count) for i in range(count+1)],repeat)
for key,take,count in [('Walk',1,36),('Run',3,28)]:
    f,h=gait(take,count)
    a,b,c=contacts[take]
    add(key,round((c-a)/120,6),f,True,h)
bake('Idle',6.8,92,lambda t:ground(t))
bake('Start',.39,13,lambda t:ground(t,'Start'),False)
bake('Stop',.52,18,lambda t:ground(t,'Stop'),False)
bake('LeftTurn',.96,14,lambda t:ground(t,'Pivot',1))
bake('RightTurn',.96,14,lambda t:ground(t,'Pivot',-1))
bake('Guard',1.94,36,lambda t:ground(t,'Guard'))
bake('CastReturn',.42,15,lambda t:ground(t,'CastReturn'),False)
bake('Touchdown',.56,19,lambda t:ground(t,'Touchdown'),False)
bake('Launch',.65,22,lift_off,False)
for name in airposes:
    sec=2.73 if name=='Hover' else 1.53
    bake(name,sec,46 if name=='Hover' else 20,lambda t:flight(t,name))
proxy.animation_data.action=bpy.data.actions['Harbour / Idle']
scene.frame_start=1;scene.frame_end=205
scene['capture']='CMU Graphics Lab Subject 02, takes 01, 03, 04, 05. NSF EIA-0196217.'
scene['axes']='The proxy has the supplied local frames. Visual movement only. No mesh or root translation.'
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Harbour-Motion.blend'),compress=True)
(root/'src/harbour-motion.json').write_text(json.dumps(packet,separators=(',',':')),encoding='utf8')
