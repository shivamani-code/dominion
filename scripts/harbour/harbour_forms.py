"""Run with Blender --background --factory-startup --python. Metres, Z up.
Export the two control rings of each closed solid for Harbour's fracture mesh.
The retained blocks and occupied floor cores are in the game, not this file.
"""
import bpy, json, math, re
from pathlib import Path
from math import sin,cos,pi
root=Path(__file__).resolve().parents[2]
out=root/'src/harbour'
folder=root/'art/harbour/forms-01'
folder.mkdir(parents=True,exist_ok=True)
scene=bpy.data.scenes.new('Harbour | structural volumes')
scene.unit_settings.system='METRIC'
bpy.context.window.scene=scene
geo=bpy.data.collections.new('COL_Geo')
scene.collection.children.link(geo)
for label in ('COL_Reference','COL_Blockout','COL_Collision','COL_Instances'):
    scene.collection.children.link(bpy.data.collections.new(label))
guide=bpy.data.objects.new('Scale reference | 1 m',None)
guide.empty_display_size=1
bpy.data.collections['COL_Reference'].objects.link(guide)
materials=[]
for name,rgb in [('Curtain',(0.10,0.27,0.34)),('Frame',(0.41,0.46,0.47)),('Plant',(0.09,0.13,0.14)),('Terracotta',(0.38,0.17,0.09)),('Frit',(0.63,0.66,0.6)),('Greenhouse',(0.12,0.34,0.29))]:
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1)
    materials.append(m)
def collection(key):
    c=bpy.data.collections.new(key)
    geo.children.link(c)
    return c
def loft(name,rings,kind,group):
    n=len(rings[0])
    verts=[(x,-z,y) for ring in rings for x,y,z in ring]
    faces=[tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a=j*n+i;b=j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(materials[kind])
    mesh.update()
    obj=bpy.data.objects.new('SM_'+name,mesh)
    group.objects.link(obj)
    return [[round(x,4),round(z,4),round(-y,4)] for x,y,z in (v.co for v in mesh.vertices)]
# The profile is a series of cross sections. Each is storey, signed centre,
# full span as a fraction of the current plate, projection in metres.
plan={}
for line in (out/'plan.ts').read_text('utf8').splitlines():
    if '{id:' not in line:continue
    rec=dict(re.findall(r"(\w+):('[^']*'|[-.0-9]+)",line.split("name:",1)[1]))
    val=lambda k,default=0:float(rec.get(k,default))
    idx=int(re.search(r'id:(\d+)',line)[1])
    style=rec['style'].strip("'")
    plan[idx]=(val('x'),val('z'),val('w'),val('d'),int(val('levels')),int(val('front')),val('step',90),val('setback'),val('height',{'works':5,'loft':3.65}.get(style,4.12)),.165)
parts=[]
book=[]
def form(i,title,*wings):
    x,z,w,d,n,front,step,setback,pitch,base=plan[i]
    group=collection(str(i)+' '+title)
    for wing,(relative,kind,splay,keys) in enumerate(wings):
        side=(front+relative)%4
        right=[(1,0),(0,-1),(-1,0),(0,1)][side]
        normal=(-right[1],right[0])
        for a,b in zip(keys,keys[1:]):
            start,stop=a[0],b[0]
            for j in range(start,stop):
                shrink=setback if j>=step else 0
                span=(d if side%2 else w)-2*shrink
                wall=(w if side%2 else d)*.5-shrink
                def section(k):
                    t=(k-start)/(stop-start)
                    mid,width,reach=[p+(q-p)*t for p,q in zip(a[1:],b[1:])]
                    def pt(u,v):
                        return (x+right[0]*u+normal[0]*v,base+pitch*k,z+right[1]*u+normal[1]*v)
                    u=mid*span;half=width*span*.5
                    return [pt(u-half*splay,wall+reach),pt(u+half*splay,wall+reach),
                        pt(u+half,wall-.084),pt(u-half,wall-.084)]
                data=loft(f'{i}_{wing}_{j}',[section(j),section(j+1)],kind,group)
                parts.append([i,j,kind,data])
    book.append((i,title,len(wings),len(group.objects)))
# Central and western headlands
form(201,'Hikari | twin offset exchange blades',
 (1,0,.72,[(1,.09,.65,.8),(5,.11,.66,2.38),(11,-.04,.45,3.07),(15,-.19,.25,.45)]),
 (3,1,.44,[(2,-.29,.3,.57),(8,-.13,.32,2.62),(13,.26,.29,1.43)]))
form(202,'Quay | double market hoods',
 (0,3,.76,[(1,-.222,.44,1.1),(2,-.222,.44,2.26),(3,-.222,.44,.6)]),
 (0,5,.93,[(1,.22,.41,1.65),(3,.22,.41,1.98)]))
form(210,'West archive | cantilevered reading hall and stack',
 (0,4,.84,[(3,0,.85,.69),(5,0,.9,2.95),(7,.06,.74,3.59)]),
 (3,2,.64,[(1,-.21,.31,1.78),(9,-.15,.29,3.86),(12,-.15,.24,1.53)]))
form(211,'Koyo | descending garden loggias',
 (0,5,.86,[(1,-.03,.81,2.83),(4,0,.71,2.7),(7,.11,.5,1.83),(10,.26,.27,.91)]))
form(212,'Annex | high corner box and low return',
 (0,3,.9,[(1,.212,.49,.74),(3,.212,.49,2.94),(6,.212,.49,2.04)]),
 (3,1,.71,[(1,0,.76,1.62),(3,0,.68,1.95)]))
form(213,'Orchid | flared thermal lanterns',
 *[(0,5,.52,[(1,k,.272,.46),(3,k,.302,h),(4,k,.177,.64)]) for k,h in [(-.31,1.32),(0,2.61),(.31,1.68)]])
form(214,'Pier supply | two-storey suspended loading dock',
 (0,2,1,[(2,0,.91,1.14),(3,0,.91,3.65),(4,-.09,.58,3.65)]))
form(215,'Substation | raked transformer housings',
 *[(0,2,.62,[(1,x,.25,d),(k,x,.184,.42)]) for x,d,k in [(-.31,3.23,7),(0,2.31,5),(.31,1.94,4)]])
form(216,'Breakwater | windward wedge and lee bridge',
 (2,0,.27,[(1,-.14,.624,1.67),(6,0,.85,4.36),(10,.19,.48,1.52)]),
 (0,4,.83,[(4,.17,.57,2.37),(6,.04,.76,2.19)]))
form(217,'Chapel | bifurcated nave',
 *[(0,4,.39,[(1,s*.249,.416,2.73),(3,s*.117,.202,.51)]) for s in [-1,1]])
# Northern district
form(220,'Seawall | lateral transfer gantry',
 (0,2,.94,[(1,-.34,.21,1.73),(8,-.34,.21,2.52),(10,0,.86,3.23),(12,0,.84,1.21)]))
form(221,'Flux | two diagonal furnace shafts',
 *[(1,1,.57,[(1,x,.203,1.76),(9,x+.13,.177,h),(17,x+.29,.165,1.17)]) for x,h in [(-.36,2.79),(-.06,1.39)]])
form(222,'Arcade North | three offset tenancies',
 (0,0,.82,[(1,-.17,.59,1.41),(8,-.17,.59,2.98)]),
 (0,4,.7,[(8,.16,.55,1.82),(16,.16,.55,4.42)]),
 (0,0,.9,[(16,-.146,.644,3.71),(21,-.26,.366,3.47),(24,-.26,.211,.47)]))
form(223,'Hana | vault spine and projecting boardroom',
 (1,3,.82,[(1,0,.43,1.55),(9,.23,.346,1.74),(13,.118,.638,2.82),(15,.118,.638,2.82)]))
form(224,'Cobalt | split chisel',
 (0,0,.46,[(1,-.204,.48,.81),(13,-.18,.478,4.87),(28,-.08,.26,.53)]),
 (0,1,.54,[(1,.252,.34,1.73),(19,.251,.273,4.33),(25,.15,.178,.62)]))
form(225,'Meridian | Great Hall suspended lens',
 (0,4,.53,[(5,0,.23,.67),(13,0,.834,3.73),(20,0,.632,5.11),(28,0,.174,.62)]))
form(226,'Rail HQ | staggered signal cantilevers',
 *[(3,1,.93,[(j,x,.564,.57),(j+2,x,.564,h),(j+4,x,.564,h)]) for j,x,h in [(1,-.15,2.47),(7,.152,2.83),(15,0,3.47)]])
form(227,'Tidal west | weather prow',
 (0,0,.32,[(1,0,.905,.61),(7,0,.91,4.85),(17,.18,.516,3.11),(23,.318,.206,.48)]))
form(228,'Tidal east | tiered leeward galleries',
 (0,5,.91,[(2,-.162,.61,2.53),(7,-.162,.61,3.83),(13,.11,.71,3.83),(17,.23,.42,.82)]),
 (1,4,.84,[(9,0,.423,1.23),(23,0,.424,3.22)]))
form(229,'Botanical | three cascading conservatories',
 *[(0,5,.44,[(1,u,.287,4.42),(h,u,.267,.61)]) for h,u in [(3,-.31),(5,0),(6,.31)]])


# Museum, laboratories and southern rail district
form(230,'North gallery | prism fan',
 *[(0,4,.36,[(1,u,.221,.92),(4,u,.25,reach)]) for u,reach in [(-.287,1.66),(0,2.91),(.287,4.01)]])
form(231,'South gallery | long enclosed sculpture ramp',
 (0,0,.91,[(1,-.321,.298,2.36),(4,.278,.39,2.43)]))
form(232,'Marine lab | outrigger tanks',
 *[(2,1,.62,[(1,x,.32,.67),(3,x,.334,h),(6,x,.257,h)]) for x,h in [(-.27,3.61),(.26,2.29)]])
form(233,'Canal dining | widening lantern',
 (0,3,.56,[(1,0,.28,.72),(2,0,.686,1.89),(4,0,.925,2.68)]))
form(234,'Precision works | fluted clean rooms',
 *[(0,1,.82,[(1,x,.187,1.57),(plan[234][4],x,.189,reach)]) for x,reach in [(-.36,1.14),(-.103,3.32),(.137,2.86),(.375,1.08)]])
form(240,'Kino | sloping projection theatre',
 (0,2,.77,[(1,.11,.63,.59),(4,0,.867,3.26),(5,0,.81,3.27)]))
form(241,'Station traders | opposing bays',
 (0,3,.86,[(1,-.222,.426,2.66),(4,-.22,.419,.72)]),
 (0,4,.53,[(1,.226,.403,.41),(4,.21,.458,3.11)]))
form(242,'Sleeper hotel | hanging corner rooms',
 (1,0,.83,[(2,-.113,.663,1.48),(5,.063,.861,2.24)]),
 (0,5,.72,[(1,.28,.352,.87),(4,.245,.409,2.69)]))
form(243,'Customs | inverted weighing shed',
 (0,1,.96,[(1,0,.19,.48),(3,0,.908,2.92),(4,0,.912,2.12)]))
form(244,'Brickworks | climbing kilns',
 *[(0,3,.741,[(1,x,.209,2.26),(end,x,.142,1.11)]) for x,end in [(-.343,3),(-.113,4),(.12,6),(.352,7)]])
form(245,'Telecom | stacked relay housings',
 (0,2,.86,[(1,-.265,.328,2.62),(9,-.256,.312,3.1),(11,-.276,.245,.61)]),
 (3,1,.63,[(3,.117,.637,.94),(6,.04,.781,3.36),(8,.04,.773,1.57)]))
form(246,'Freight market | split loading horns',
 *[(0,3,.56,[(1,s*.112,.18,.79),(4,s*.27,.312,2.76),(5,s*.27,.298,1.48)]) for s in [-1,1]])
form(247,'Central freight | transverse sorter',
 (0,2,.94,[(2,0,.884,3.16),(3,0,.873,3.11),(5,-.256,.287,1.65)]))
form(248,'Terminal 06 | swept control room',
 (1,0,.64,[(1,.292,.313,.71),(5,-.012,.67,1.96),(7,-.073,.771,3.17)]))
# Fixed V6 cores. Keep the street windows, through-routes, ramp mouth,
# campaign openings, original floor levels and upper tower foundations.
for i,x,z,w,d,n,front,pitch,base in [
 (44,-40.2,-48.75,16.68,31.51,8,0,3.392,10.74),
 (43,-15.22,-48.75,16.68,31.51,8,0,3.392,10.74),
 (65,7.68,-48.75,16.68,31.51,8,0,3.392,10.74),
 (25,-37.15,18.3,30.91,16.74,5,2,3.678,4.541),
 (53,49.9,20.5,30.78,15.78,5,2,3.566,4.882),
 (56,-16.255,-48.7,77.4,43.34,2,2,3.12,4.581),
 (33,31.45,-49,20.89,40.79,7,0,3.5,.035),
 (34,31.45,-49,20,40,2,0,1.39,24.48),
 (35,53.065,-58.925,24.54,24.87,7,1,3.5,.035),
 (235,128,-4,30.9,42,4,1,3.58,.175),
 (250,-10,104,21.51,59.94,2,3,2.11,11.286),
 (283,26,-166.7,30,10.5,2,2,.699,4.89)]:
    plan[i]=(x,z,w,d,n,front,90,0,pitch,base)
form(44,'Atrium | western portal gallery',(3,4,.42,[(0,0,.74,1.96),(5,.21,.291,3.57),(8,.31,.234,1.08)]))
form(43,'Aeris base | rising counterweight',(2,1,.67,[(0,-.23,.42,.83),(5,0,.71,3.74),(8,.236,.357,2.12)]))
form(65,'Sora base | cascading sun rooms',(2,5,.76,[(0,.24,.416,3.68),(3,0,.83,2.53),(8,-.24,.412,1.37)]))
form(25,'Vale arcade | wedding salon',(2,3,.68,[(0,.13,.62,.89),(4,-.09,.751,3.63),(5,-.09,.754,3.59)]))
form(53,'Mira podium | splayed observatory legs',*[(2,1,.42,[(0,s*.307,.21,2.47),(5,s*.104,.17,2.11)]) for s in [-1,1]])
form(56,'Archive | offset reading rooms',(0,0,.74,[(0,-.043,.229,1.32),(2,-.069,.278,2.6)]))
form(33,'Parkade | external exhaust bank',(2,2,.51,[(1,-.193,.398,1.88),(6,-.142,.475,1.07),(7,.084,.684,.94)]))
form(34,'Garage roof | cantilevered transfer booth',(3,4,.67,[(0,.067,.218,.82),(2,.081,.278,1.61)]))
form(35,'Helix | outboard lift',(0,1,.76,[(0,0,.202,1.33),(4,0,.214,2.54),(7,0,.145,1.86)]))
form(235,'Museum | central oriel above the dais',(0,4,.29,[(1,0,.28,1.08),(3,0,.351,4.22),(4,0,.22,1.3)]))
form(250,'Bay Line | suspended dispatch box',(0,0,.89,[(0,.066,.154,.74),(2,.057,.208,2.08)]))
form(283,'North Pier | flying breakwater brow',(0,1,.83,[(0,0,.215,.44),(1,0,.39,1.71),(2,0,.433,1.42)]))
# Narrow frontage cuts. From west to east, each signed span, projection and
# change in handedness is composed separately. Rear courts remain free.
rows=[(107,-51.18,2),(6,-46.24,3),(117,-41.29,2),(108,-36.30,2),
 (7,-31.37,3),(118,-26.49,3),(119,-21.52,4),(111,-16.59,2),
 (8,-11.56,2),(120,-6.59,4),(116,-1.60,4),(9,3.38,2),
 (2,8.38,3),(112,13.36,2),(10,18.32,2),(3,23.31,2),
 (115,28.30,3),(11,33.29,2),(4,38.26,2),(114,43.25,3),
 (15,48.25,3),(5,53.26,2),(113,58.24,3),(14,63.34,2)]
# prefix, material, face taper, section knots at consecutive levels
houses=[
 ('Screen rake',2,.85,[(0,.84,.57),(0,.86,1.51),(0,.86,2.37)]),
 ('Lantern',3,.44,[(-.24,.36,2.18),(-.16,.57,1.59),(.11,.61,.84),(.27,.32,.67)]),
 ('Transom box',0,.99,[(-.117,.62,2.42),(-.117,.62,2.42)]),
 ('V cut',4,.29,[(0,.21,.73),(0,.63,2.21),(0,.928,2.14)]),
 ('Climber',1,.72,[(-.28,.31,.69),(0,.41,1.15),(.232,.402,1.81),(.232,.42,2.48)]),
 ('Stack',1,.83,[(.23,.42,1.99),(.23,.42,1.92),(0,.936,2.16),(0,.932,1.54)]),
 ('Telescope',2,.63,[(0,.897,2.28),(0,.89,1.91),(.083,.647,1.13),(.17,.421,.91),(.19,.327,1.47)]),
 ('Tea bow',5,.47,[(.11,.64,.67),(.051,.78,2.36),(-.04,.536,.76)]),
 ('Crank',4,.75,[(-.28,.339,1.99),(.277,.34,1.71),(.289,.302,1.43)]),
 ('Print room',2,.96,[(0,.51,.73),(-.13,.67,1.79),(-.14,.67,2.04),(.201,.471,2.14)]),
 ('Cantilever',0,.71,[(.207,.507,.78),(.207,.507,.79),(0,.898,2.52),(0,.883,2.49)]),
 ('Garden notch',5,.76,[(.246,.368,1.54),(0,.94,1.05),(-.238,.332,.62)]),
 ('Hourglass',3,.59,[(0,.937,1.91),(0,.349,.87),(0,.353,1.01),(0,.944,2.31)]),
 ('Watch loft',3,.43,[(-.147,.595,2.24),(-.146,.603,1.86),(.159,.427,.62)]),
 ('Studio',1,.96,[(.214,.473,1.17),(.217,.475,2.28)]),
 ('Studio step',2,.78,[(.214,.476,2.17),(.216,.475,.87),(0,.761,.74)]),
 ('Broadcast bay',2,.67,[(-.21,.52,.88),(.17,.532,1.49),(-.18,.483,1.91),(-.18,.396,2.12)]),
 ('Test cell',0,.51,[(0,.891,1.96),(0,.86,2.32),(0,.376,1.92)]),
 ('High press',4,.89,[(.139,.592,.73),(-.111,.706,2.46)]),
 ('Instrument bay',1,.77,[(.12,.627,.66),(0,.889,1.43),(-.124,.61,2.47),(-.119,.6,.66)]),
 ('Tea stair',5,.41,[(-.256,.402,1.45),(-.19,.514,1.81),(-.117,.656,2.21),(0,.922,2.53)]),
 ('Shade room',5,.63,[(.172,.49,1.71),(.17,.53,1.37),(.174,.58,.69)]),
 ('Dispensary',0,.91,[(-.199,.477,2.17),(-.199,.481,2.11),(.207,.497,1.88),(.21,.462,.8)]),
 ('Marquee end',3,.38,[(0,.92,2.41),(0,.788,1.46),(.263,.296,1.18)])]
for (idx,x,n),(name,kind,taper,keys) in zip(rows,houses):
    plan[idx]=(x,63.22,4.792,18.28,n,2,90,0,3.613,5.397)
    form(idx,'Palace | '+name,(0,kind,taper,[(j+n-len(keys)+1,*key) for j,key in enumerate(keys)]))

# Full tower lofts. Relative heights allow the south transfer storeys to
# follow their actual surviving base slabs. Each row controls a whole floor.
towers={}
def tower(idx,name,cx,cz,base,stops):
    n=stops[-1][0]
    group=collection(str(idx)+' '+name)
    rings=[]
    for k in range(n+1):
        a,b=next((a,b) for a,b in zip(stops,stops[1:]) if a[0]<=k<=b[0])
        t=(k-a[0])/(b[0]-a[0])
        u,v,w,d,r=[p+(q-p)*t for p,q in zip(a[1:],b[1:])]
        ring=[]
        for i in range(4):
            x=cx+u+(1 if i<2 else -1)*(w/2-r)
            z=cz+v+(1 if i in (0,3) else -1)*(d/2-r)
            for j in range(5):
                phi=(i+j/4)*pi/2
                ring.append([x+r*sin(phi),base+.42+k*4.26,z+r*cos(phi)])
        rings.append(ring)
    data=loft(str(idx)+'_storey_loft',rings,0,group)
    seq=[]
    for k in range(n+1):
        p=data[k*20:k*20+20]
        x=(p[4][0]+p[14][0])/2
        z=(p[0][2]+p[10][2])/2
        seq.append([round(a,4) for a in (x,z,p[4][0]-p[14][0],p[0][2]-p[10][2],p[4][0]-p[0][0])])
    towers[idx]=seq
    book.append((idx,name,'full loft',str(n)+' storeys'))
# floor, X and Z shift, width, depth, radius
tower(302,'Aeris | faceted glacial wedge',-15.22,-48.75,38.29,[
 (0,0,0,14.57,26.44,.87),(5,-.86,.14,15.11,25.71,.77),(6,-1,0,14.5,25,.74),
 (11,-1.84,-1.6,13.94,22.1,.71),(15,-3.01,-3.44,11.77,17.87,.62),(18,-3.73,-5.66,9.85,12.41,.48)])
tower(303,'Sora | pinched oval with broad flight deck',7.68,-48.75,38.29,[
 (0,0,0,14.43,25.65,3.41),(4,1.06,.24,11.06,18.24,5.06),(6,1.1,.48,13.14,20.25,4.11),
 (9,1.61,1.01,17.34,23.16,4.48),(11,1.61,1.01,16.93,22.8,4.32)])
tower(304,'Vale | receding hotel terraces',-37.15,18.3,23.24,[
 (0,0,0,27.2,14.53,1.59),(3,-.42,-.44,27.21,14.22,1.52),(4,-2.21,.01,23.08,13.23,1.34),
 (6,-2.21,.01,23.08,13.23,1.34),(7,-4.82,.56,17.67,11.99,.91),(9,-4.82,.56,17.67,11.99,.91)])
tower(305,'Mira | reverse cantilever and narrow cap',49.9,20.5,22.97,[
 (0,0,0,26.07,14.32,1.13),(5,-2.82,0,20.03,13.94,1.11),(10,.31,.14,26.12,13.99,1.68),
 (11,2.28,.31,27.82,14.08,1.44),(14,4.89,.52,17.36,11.69,1.15),(16,6.11,.31,11.86,10.74,1.02)])
tower(316,'Kino | folded theatre stack',-43.77,63.056,17.933,[
 (0,0,0,17.63,13.74,.61),(3,-.23,0,19.58,14.69,.62),(4,-1.97,0,15.33,11.14,.59),
 (6,.39,0,17.34,12.37,.64),(7,-.89,0,13.93,11.6,.61),(9,-1.7,0,10.17,9.11,.59)])
tower(317,'Iris | elliptical needle',-11.54,63.12,21.547,[
 (0,0,0,21.93,15.37,5.17),(5,-1.67,.07,20.42,14.87,5.43),(10,-2.67,.33,15.22,12.7,5.72),
 (15,-3.21,.68,11.01,10.89,4.25),(17,-3.21,.68,10.86,10.47,3.91)])
tower(318,'Rin | elevated lantern on short neck',25.77,63.07,17.933,[
 (0,0,0,17.31,14.36,1.19),(2,0,0,12.61,11.21,1.38),(4,.37,0,16.96,13.16,2.34),
 (5,.26,0,19.47,14.84,2.37),(7,.26,0,19.47,14.84,2.37)])
tower(319,'Tide | stepped lean-to the docks',50.747,63.035,17.933,[
 (0,0,0,17.86,15.22,.93),(4,0,0,17.86,15.22,.93),(5,.94,1.01,15.63,12.98,.81),
 (9,3.72,1.92,15.62,12.97,.81),(10,5.41,2.27,11.47,10.38,.48),(13,6.66,2.89,10.47,9.2,.48)])
# Use the actual Blender vertex rings as source data. No glTF loader or
# duplicate static geometry. Preserve the editable file separately.
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'Harbour-structural-lofts.blend'),compress=True)
(out/'lofts.generated.ts').write_text(
    '// Generated from Blender control meshes by scripts/harbour/harbour_forms.py\n'
    'import type {Point} from "./kit.ts";\n'
    'export const towers:Record<number,number[][]>='+json.dumps(towers,separators=(',',':'))+';\n'
    'export const inserts:[number,number,number,Point[]][]=[\n'+
    ',\n'.join(json.dumps(row,separators=(',',':')) for row in parts)+'\n];\n',encoding='utf8')
(root/'docs/harbour/FORM-REGISTER.md').write_text(
    '# Harbour structural forms, 28 December 2026\n\n'
    'Each row describes a Blender model. Smaller buildings retain the occupied original core. '
    'The wings are additional solid floor volumes, not extra enterable rooms. '
    'The eight full lofts control the actual floor outlines of their towers. '
    'The register is a modeling record. Visual, structural and performance results remain untested.\n\n'
    '| Actor | Design | Wings or loft | Sections |\n|---|---|---|---|\n'+
    ''.join(f'| {i} | {title.replace("|","/")} | {count} | {solids} |\n' for i,title,count,solids in book),
    encoding='utf8')
