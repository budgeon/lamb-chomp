"""Ink and wash: static art generator. Writes Ink.dc.html and InkParts.dc.html beside itself (git-ignored)."""
import math, random, os
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=HERE
INK='#1c2333'
def f(v):
    s='%.1f'%v
    s=s.rstrip('0').rstrip('.')
    return '0' if s=='-0' else s
def rnd(s): return random.Random(s)
def P(d,c,**k):
    return f'<path d="{d}" fill="{c}"'+''.join(f' {n.replace("_","-")}="{v}"' for n,v in k.items())+'></path>'
def cat(pts,closed=False,step=6):
    """Catmull-Rom resample to roughly even points."""
    n=len(pts); out=[]
    for i in range(n if closed else n-1):
        g=(lambda j:pts[j%n]) if closed else (lambda j:pts[max(0,min(n-1,j))])
        a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
        m=max(1,round(math.dist(b,c)/step))
        for k in range(m):
            t=k/m
            out.append(tuple(.5*(2*b[q]+(c[q]-a[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*t*t+(3*b[q]-a[q]-3*c[q]+d[q])*t**3) for q in(0,1)))
    if not closed: out.append(pts[-1])
    return out
def num(*v):
    o=''
    for x in v:
        q=f(x)
        q=q.replace('0.','.',1) if q.startswith('0.') or q.startswith('-0.') else q
        o+=q if (not o or q[0]=='-' ) else ' '+q
    return o
def qpath(p):
    """Closed smooth path through midpoints, in relative coordinates."""
    n=len(p); m=lambda i:(round((p[i][0]+p[(i+1)%n][0])/2,1),round((p[i][1]+p[(i+1)%n][1])/2,1))
    c=m(n-1); d='M'+num(*c); last=''; k=None
    for i in range(n):   # "t" repeats the mirrored control point; fall back to "q" when rounding drifts
        e=m(i); q=(round(p[i][0]-c[0],1),round(p[i][1]-c[1],1)); w=(e[0]-c[0],e[1]-c[1])
        if k and math.dist(k,(p[i][0]-c[0],p[i][1]-c[1]))<.36: cmd,g='t',num(*w)
        else: cmd,g='q',num(*q,*w); k=q
        d+=(cmd if cmd!=last else '' if g[0]=='-' else ' ')+g; last=cmd
        k=(w[0]-k[0],w[1]-k[1]); c=e
    return d+'z'
def mix(a,b,t):
    h=lambda c:[int(c[i:i+2],16) for i in(1,3,5)]
    return '#'+''.join('%02x'%round(x+(y-x)*t) for x,y in zip(h(a),h(b)))
def merge(o):
    """Join neighbouring pen strokes of one colour into one path (they all wind the same way)."""
    import re
    def j(m):
        ds=re.findall(r'<pen d="([^"]*)"',m.group(0)); return f'<path d="{"".join(ds)}" fill="{m.group(2)}"></path>'
    return re.sub(r'(<pen d="[^"]*" fill="([^"]*)"></pen>)(?:<pen d="[^"]*" fill="\2"></pen>)*',j,o)
def pen(pts,w,c=INK,R=None,step=7,lo=.22,raw=False,press=.5,**k):
    """A dip-pen stroke: a filled shape, thin at the ends, fat where pressed."""
    R=R or rnd(len(pts)*7+int(pts[0][0]*10)); s=pts if raw else cat(pts,step=step)
    if len(s)<3: s=[s[0],((s[0][0]+s[-1][0])/2,(s[0][1]+s[-1][1])/2),s[-1]]
    n=len(s); L=[];Q=[]
    for i,(x,y) in enumerate(s):
        a=s[max(0,i-1)]; b=s[min(n-1,i+1)]; dx,dy=b[0]-a[0],b[1]-a[1]; h=math.hypot(dx,dy) or 1
        t=i/(n-1); t=t**(math.log(.5)/math.log(press))
        q=w/2*(lo+(1-lo)*math.sin(math.pi*t)**.7)*R.uniform(.78,1.2)
        L.append((x-dy/h*q,y+dx/h*q)); Q.append((x+dy/h*q,y-dx/h*q))
    d=qpath(L+Q[::-1])
    return P(d,c,**k) if k else f'<pen d="{d}" fill="{c}"></pen>'
def loop(pts,w,c=INK,seed=1,parts=3,step=6,**k):
    """Closed outline drawn as a few overlapping pen strokes that never quite register."""
    R=rnd(seed); s=cat(pts,True,step); n=len(s); o=''; st=R.randrange(n)
    for j in range(parts):
        a=st+n*j//parts; m=n//parts+(1 if j%2 else 2)
        o+=pen([(s[(a+i)%n][0]+R.uniform(-.3,.3),s[(a+i)%n][1]+R.uniform(-.3,.3)) for i in range(m)],w*R.uniform(.8,1.2),c,R,raw=True,lo=.35,**k)
    return o
def wash(pts,c,edge=None,ew=1.8,op=None,eo=.7,dash=None,step=11,dx=0,dy=0):
    """Transparent colour. With an edge, pigment pools unevenly at the rim; with op, a glaze that dries darker at its rim."""
    q=[(x+dx,y+dy) for x,y in cat(pts,True,step)]; d=qpath(q)
    if edge:
        R=rnd(int(q[0][0]*31+q[1][1]*17)+len(q)); n=len(q); A=sum(q[i][0]*q[(i+1)%n][1]-q[(i+1)%n][0]*q[i][1] for i in range(n)); g=1 if A>0 else -1; I=[]
        for i,(x,y) in enumerate(q):
            u,v=q[(i+1)%n][0]-q[i-1][0],q[(i+1)%n][1]-q[i-1][1]; h=math.hypot(u,v) or 1; w=ew*R.choice((.12,.5,.8,1.1,1.6)); I.append((x-g*v/h*w,y+g*u/h*w))
        return P(d,mix(c,edge,eo))+P(qpath(I),c)
    if op: return P(d,c,fill_opacity=f'{op*.8:.2f}',stroke=c,stroke_opacity=f'{op*.5:.2f}',stroke_width=1.5)
    return P(d,c)
def blob(x,y,rx,ry,R,n=9,j=.08,ph=0):
    return [(x+rx*math.cos(a)*(1+R.uniform(-j,j)),y+ry*math.sin(a)*(1+R.uniform(-j,j))) for a in [ph+2*math.pi*i/n for i in range(n)]]
def dot(x,y,r,c,ry=None,op=None): return f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="{f(r)}" ry="{f(ry or r)}" fill="{c}"'+(f' opacity="{op}"' if op else '')+'></ellipse>'
def limb(pts,w,c,seed=1,ow=2.6,lo=.8,hi=None,step=9):
    """An inked and washed bar: legs, twigs, rails."""
    o=pen(pts,w+ow,INK,rnd(seed),step,lo)+pen(pts,w,c,rnd(seed+1),step,lo)
    if hi: o+=pen([(x-w*.12,y-w*.2) for x,y in pts],w*.34,hi,rnd(seed+2),step,.4)
    return o
def cell(R,i=2,j=1.3):
    a,b=i,100-i
    p=[(a+5,a),(30,a),(52,a),(74,a),(b-5,a),(b,a+5),(b,30),(b,54),(b,76),(b,b-5),(b-5,b),(72,b),(50,b),(28,b),(a+5,b),(a,b-5),(a,72),(a,48),(a,26),(a,a+5)]
    return [(x+R.uniform(-j,j),y+R.uniform(-j,j)) for x,y in p]

SUMMER=dict(g='#7fc043',g2='#58a02f',gl='#b3dc5e',gd='#2f7430',gi='#164226',seed='#f4c542',s='#bd8250',s2='#a0673a',sl='#d6a272',si='#5a321d',gap='#f3dfb4')
AUTUMN=dict(g='#e58f35',g2='#c96a22',gl='#f7bd5c',gd='#97401d',gi='#5a2113',seed='#ffe28a',s='#8a6274',s2='#6f4a60',sl='#a88093',si='#3a2136',gap='#f3dcc4')
MOON=dict(g='#4fae9d',g2='#2f8a84',gl='#8fd6bd',gd='#1b6066',gi='#0c323f',seed='#f7e7a0',s='#7f8cc4',s2='#6371ad',sl='#a3aedb',si='#2b3468',gap='#dbe4f5')
S=SUMMER
# ---------- ground ----------
def bloom(x,y,rx,ry,c,R,op=.3):
    """A back-run: water pushed the pigment out to a crinkled rim."""
    return P(qpath([(a,b) for a,b in blob(x,y,rx,ry,R,17,.13)]),c,fill_opacity=f'{op*.55:.2f}',stroke=c,stroke_width=2,stroke_opacity=f'{min(1,op*1.7):.2f}')
def miss(p,R):
    """Slivers of bare paper where the brush skipped."""
    y=R.uniform(16,60); x=R.uniform(16,56); return pen([(5.5,y),(4.8,y+8),(6.4,y+17)],3.4,p['gap'],R)+pen([(x,5.4),(x+9,4.6),(x+19,6.4)],3.2,p['gap'],R)+pen([(x+24,6),(x+27,5.4),(x+31,6.2)],2.4,p['gap'],R)
def soil(p,seed,extra=''):
    R=rnd(seed); c=cell(R)
    o=wash(c,p['s'],p['s2'],2.6,eo=.85)
    x,y=R.uniform(28,44),R.uniform(26,44)
    o+=wash(blob(x,y,22,13,R,8,.2),p['sl'],op=.6)
    o+=wash([(8,70),(26,64),(48,74),(70,66),(92,58),(93,80),(90,93),(60,94),(30,93),(8,92)],p['s2'],op=.42,dy=R.uniform(-7,7) if seed%2 else 0)
    o+=bloom(R.uniform(58,72),R.uniform(36,62),27,18,p['s2'],R,.26)+miss(p,R)
    for _ in range(10):
        a,b=R.uniform(10,90),R.uniform(12,90); o+=dot(a,b,R.uniform(.8,1.7),p['si'],R.uniform(.7,1.2),'.75')
    for _ in range(3):
        a,b=R.uniform(14,74),R.uniform(18,86); o+=pen([(a,b),(a+6,b-1.5),(a+R.uniform(9,13),b+.6)],1.7,p['si'],R,opacity='.7')
    if extra=='stub':
        for a,b in((24,36),(68,26),(72,74)):
            for d in(-3.5,0,3.6): o+=pen([(a+d,b),(a+d*1.2,b-4),(a+d*1.7,b-R.uniform(6,10))],2.6,p['gd'],R,press=.3)
    if extra=='hoof':
        for a,b in((26,80),(47,66),(62,42),(84,28)):
            for d in(-1,1): o+=pen([(a+d*2.4-2,b+5),(a+d*4,b),(a+d*1.6+2.5,b-5)],4,p['si'],R,opacity='.55')
    return o
def scrib(x,y,s,c,R,w=2.5):
    """A tuft in one zigzag: the pen never leaves the paper."""
    o=''
    for dx,l,h in((-5,-8,9),(-1.5,-2,14),(2,4,12.5),(5.5,10,8)):
        o+=pen([(x+dx*s,y),(x+(dx+l*.3)*s,y-h*.6*s),(x+(dx+l*.75)*s,y-h*s*R.uniform(.9,1.15))],w*s,c,R,press=.32)
    return o+pen([(x-7*s,y+.6),(x,y+1.6),(x+8*s,y)],1.5*s,c,R)
def grass(p,seed,tall=False):
    R=rnd(seed); o=wash(cell(R),p['g'],p['gd'],2.8,eo=.75)
    o+=wash([(4,62),(20,70),(40,62),(62,74),(84,60),(96,50),(96,76),(94,94),(60,96),(28,95),(5,94)],p['g2'],op=.62,dy=R.uniform(-4,5))
    if tall: return o
    o+=bloom(R.uniform(34,64),R.uniform(52,64),28,19,p['g2'],R,.4)+miss(p,R)
    o+=wash(blob(R.uniform(28,38),R.uniform(20,28),22,11,R,8,.2),p['gl'],op=.85)+wash(blob(R.uniform(66,76),R.uniform(46,54),14,7,R,8,.2),p['gl'],op=.7)
    sp=[[(26,38),(68,30),(44,66),(78,80),(18,88)],[(36,34),(76,44),(22,70),(58,84)],[(22,34),(58,48),(80,28),(32,84),(76,84)]][seed%3]
    for x,y in sp: o+=scrib(x+R.uniform(-2,2),y,R.uniform(1,1.25),p['gi'],R)
    for i in range(5):
        x=12+i*18+R.uniform(-4,4); o+=pen([(x,7),(x+1,1),(x+R.uniform(-2,5),-5)],2.8,p['gd'],R,press=.3)
    return o
def tall(p,seed):
    R=rnd(seed); o=grass(p,seed,True)
    o+=wash([(5,92),(4,50),(12,22),(26,10),(40,20),(52,6),(66,18),(80,8),(92,26),(96,56),(95,93),(50,97)],p['g2'],op=.95)
    def blade(x,h,l,w,c): return pen([(x,95),(x+l*.12,95-h*.45),(x+l*.45,95-h*.8),(x+l,95-h)],w,c,R,step=26,press=.3,lo=.12)
    for i in range(7): o+=blade(12+i*12.5,R.uniform(84,100),(i-3)*3+R.uniform(-4,4),11,p['gd'])
    for i in range(6): o+=blade(18+i*13,R.uniform(62,86),(i-2.5)*5+R.uniform(-5,5),9,p['g'])
    for i in range(5): o+=blade(20+i*15,R.uniform(36,60),(i-2)*5+R.uniform(-4,4),7.5,p['gl'])
    for i in range(8): o+=blade(10+i*11.4,R.uniform(62,98),(i-4)*2.6+R.uniform(-6,6),2.9,p['gi'])
    for x,h,l in((30,104,-9),(54,109.5,3),(74,103,8)):
        o+=pen([(x,92),(x+l*.2,92-h*.5),(x+l,95-h+8)],2.6,p['gi'],R,step=26,lo=.5)
        for k in range(4):
            yy=95-h+k*6; xx=x+l*(1-k*.1)
            for d in(-1,1):
                yk=yy+(2.5 if d<0 else 0); o+=pen([(xx,yk+5),(xx+d*4.4,yk+1),(xx+d*4,yk-4)],6.4,INK,R,step=9)+pen([(xx,yk+4),(xx+d*4,yk+.6),(xx+d*3.6,yk-2.6)],4.6,p['seed'],R,step=9)
    return o
# ---------- pieces (transparent: they sit on any soil) ----------
def rock(v=0):
    R=rnd(4+v); k=[(10,80),(9,60),(20,38),(34,18),(54,10),(72,18),(84,38),(93,62),(90,82),(70,90),(40,91),(18,89)]
    if v: k=[(8,82),(8,64),(17,50),(26,30),(46,22),(62,30),(80,34),(90,54),(93,78),(78,90),(44,91),(18,90)]
    o=wash([(16,84),(50,78),(92,72),(99,82),(92,93),(50,97),(18,93)],INK,op=.38)
    o+=wash(k,'#aebdc4')
    lit=[(12,62),(24,38),(37,21),(54,14),(64,20),(54,34),(44,42),(38,60),(24,72),(13,74)]
    if v: lit=[(11,66),(20,51),(29,34),(46,26),(58,32),(48,44),(38,50),(34,68),(22,76),(11,78)]
    o+=wash(lit,'#edf2ee')
    o+=wash([(66,22),(80,38),(91,62),(88,82),(68,89),(42,90),(52,74),(62,64),(60,44)] if not v else [(62,33),(79,37),(89,56),(91,78),(76,88),(44,90),(52,76),(64,68),(60,48)],'#6d8394',op=.9)
    o+=wash([(76,48),(90,64),(88,83),(66,89),(72,74)],'#465a70',op=.75)
    for i in range(7):   # cross-hatching on the shade side
        t=i/6; x=60+t*20; y=(44 if not v else 50)+t*18
        o+=pen([(x+5,y-8+t*4),(x-2,y+8),(x-11,y+22-t*3)],2.1,INK,R)
    for i in range(5):
        y=60+i*6; o+=pen([(62-i*2,y-3),(74,y+1),(87,y+2)],1.7,INK,R)
    o+=pen([(38,22),(46,34),(43,44),(50,56)],2.6,INK,R)+pen([(20,60),(25,68),(23,76)],2.2,INK,R)
    o+=loop(k,4.4,INK,3+v,4)
    for x,s in((13,1.05),(86,.8)): o+=scrib(x,93,s,INK,R,3)
    return o
def mud():
    R=rnd(8); o=wash(blob(50,53,44,37,R,12,.06),'#7a4a2c','#4a2a1c',2.4,op=.75)
    a=[(13,56),(18,38),(34,30),(50,21),(68,27),(82,34),(88,50),(80,64),(76,79),(56,80),(42,87),(26,79),(20,69)]; o+=wash(a,'#4b2d22','#2a1716',3)
    o+=wash(blob(49,54,28,21,rnd(6),11,.07),'#6b4431','#2f1b18',2)+wash([(25,50),(34,41),(48,40),(54,44),(44,50),(38,58),(28,60)],'#86a9ae','#3a221e',2,eo=.8)
    o+=pen([(20,46),(26,34),(40,27),(54,26)],5.4,'#dcebe8',R)+pen([(60,27.5),(64,28.5),(67,30)],4,'#dcebe8',R)
    o+=pen([(29,51),(35,45.5),(45,43)],2.6,'#e8f3ef',R)+pen([(58,71),(68,67),(73,60)],2.8,'#a9886f',R)
    o+=loop(a,3.6,INK,5,4)
    for x,y,r in((72,72,4.6),(63,76,2.8),(80,42,2.6)): o+=dot(x,y,r,'#6b4431')+loop(blob(x,y,r,r*.9,R,6,.05),1.9,INK,2,2,3)+dot(x-1.3,y-1.4,1.1,'#dcebe8')
    for x,y,r in((9,20,3.6),(90,90,4),(91,18,2.6),(12,88,2.8)): o+=dot(x,y,r,'#4b2d22',r*.75)
    return o
def twigs(bad=False):
    T=[[(3,10),(34,7),(66,10),(97,7)],[(91,3),(94,34),(90,66),(93,97)],[(97,91),(66,94),(34,90),(3,93)],[(9,97),(6,66),(10,34),(7,3)]]
    c=['#b9794a','#9a5c35','#a4653b','#c68a58']
    if bad: T[1]=[(90,3),(92,20),(90,36)]; T[2]=[(97,93),(80,92),(64,95)]; T+= [[(84,46),(94,60),(101,74)],[(50,86),(34,95),(14,94)]]; c+=['#9a5c35','#a4653b']
    o=''
    for i,t in enumerate(T):
        o+=limb(t,7,c[i],20+i,3.4,.82,'#e6b684')
        (x,y),(u,v)=t[1],t[2]; o+=dot((x+u)/2,(y+v)/2,1.4,INK,1.1)
    for x,y in((8,9),(92,9),(92,91),(8,91)):
        if bad and y>50: continue
        o+=pen([(x-5,y+5),(x,y),(x+5,y-5)],4.4,'#f3dfb4',rnd(x),lo=.7)+pen([(x-6,y+3),(x-1,y-2),(x+4,y-6)],1.5,INK,rnd(x+1))+pen([(x-3,y+6),(x+2,y+1),(x+7,y-4)],1.5,INK,rnd(x+2))
    return o
def poppy(x,y,r,R,c='#ee4430'):
    o=''
    for i,a in enumerate((-1.5,.15,1.65,3.2)):
        px,py=x+r*.42*math.cos(a),y+r*.42*math.sin(a); u,v=math.cos(a),math.sin(a)
        k=[(x-u*r*.1,y-v*r*.1),(x+u*r*.35-v*r*.62,y+v*r*.35+u*r*.62),(x+u*r*.86-v*r*.5,y+v*r*.86+u*r*.5),(x+u*r*.96,y+v*r*.96),(x+u*r*.86+v*r*.5,y+v*r*.86-u*r*.5),(x+u*r*.35+v*r*.62,y+v*r*.35-u*r*.62)]
        o+=wash(k,(c,'#ff6a45')[i in(0,3)],'#a81f26',1.5,step=7)+pen(k[1:]+k[:1],2,INK,R,7)
        o+=pen([(x+u*r*.3,y+v*r*.3),(x+u*r*.5,y+v*r*.5),(x+u*r*.68,y+v*r*.7)],1.5,'#8d1a24',R)
    return o+dot(x,y,r*.24,INK)+dot(x-r*.05,y-r*.06,r*.1,'#9ec25a')
def daisy(x,y,r,R):
    o=''; n=9; t=R.uniform(0,.6)
    for c,w,q in((INK,.46,1.16),('#fffdf4',.3,1.0)):
        d=''
        for i in range(n):
            a=2*math.pi*i/n+t; u,v=math.cos(a)*r,math.sin(a)*r; z=q*(1+.12*math.sin(i*2.3))
            d+='M'+num(x+u*.15,y+v*.15)+'q'+num(u*.35-v*w,v*.35+u*w,u*(z-.15),v*(z-.15))+'q'+num(-u*(z-.5)+v*w,-v*(z-.5)-u*w,-u*(z-.15),-v*(z-.15))+'z'
        o+=P(d,c)
    return o+dot(x,y,r*.36,INK)+dot(x-.3,y-.4,r*.27,'#f4c542')
def bed(bad=False):
    R=rnd(12); o=wash([(9,9),(50,7),(91,9),(93,50),(91,91),(50,93),(9,91),(7,50)],'#2f6b3a','#123f2a',2)+wash(blob(36,34,24,18,R,9,.12),'#5a9c43',op=.9)
    if bad: o=wash([(9,9),(50,7),(91,9),(93,50),(91,91),(50,93),(9,91),(7,50)],'#4c4a2c','#2b2a1d',2)+wash(blob(46,46,30,24,R,9,.14),'#6e4a30',op=.9)
    if not bad:
        for x,y,l in((22,28,-6),(50,24,2),(78,30,6),(24,60,-6),(50,86,3),(82,62,6),(38,58,-3),(64,58,4)):
            for d in(-5,0,5): o+=pen([(x+d,y+8),(x+d+l*.4,y),(x+d*1.7+l,y-9)],3.6,'#a5d25a' if d==0 else '#123f2a',R)
        o+=daisy(69,31,15,R)+poppy(33,33,19,R)+daisy(30,69,15,R)+poppy(66,66,20.5,R)
        return o+twigs()
    for a,b in((36,62),(60,40)):
        for d in(-1,1): o+=pen([(a+d*4,b+10),(a+d*7,b),(a+d*2.4,b-11)],7.6,'#2a1a18',R)
    for t in([(18,80),(30,78),(42,82)],[(82,24),(70,20),(56,22)],[(84,84),(76,74),(80,62)],[(16,22),(22,34),(18,46)]):
        o+=pen(t,4.6,INK,R)+pen(t,2.6,'#8fb650',R)
    o+=f'<g transform="translate(27 25) rotate(-24) scale(1 .55)">{poppy(0,0,15,R)}</g><g transform="translate(74 76) rotate(28) scale(1 .52)">{daisy(0,0,15,R)}</g>'
    for x,y,c,a in((50,18,'#e8402f',.4),(78,46,'#e8402f',1.9),(22,64,'#fffdf4',.7),(48,76,'#e8402f',2.6),(46,46,'#fffdf4',1.2),(88,58,'#fffdf4',.2),(62,60,'#fffdf4',2.2)):
        q=[(x-5*math.cos(a),y-5*math.sin(a)),(x+1,y+1),(x+5*math.cos(a),y+5*math.sin(a))]; o+=pen(q,8,INK,R)+pen(q,5.2,c,R)
    return o+twigs(True)
# ---------- sheep ----------
FL=dict(classic=dict(w='#fffaf0',sh='#b9cbdc',sh2='#8ea6c2',ln=INK,face='#f3c79d',fs='#d8956a',ear='#ef9a86',leg='#e3ab7e',halo=0),
 black=dict(w='#363a55',sh='#262a43',sh2='#171a2d',ln='#e3e6f5',face='#f7dcc0',fs='#dba784',ear='#ef9a86',leg='#f0cba6',halo=6),
 gold=dict(w='#ffd24a',sh='#e59a22',sh2='#c06f14',ln=INK,face='#fbe6c4',fs='#dfa777',ear='#ef9a86',leg='#ecc393',halo=0))
def woolpts(cx,cy,rx,ry,n,l,seed,per=6):
    """Scribbled wool: a trochoid, so each bump ends in a little inward loop."""
    R=rnd(seed); N=n*per; am=[R.uniform(.72,1.28) for _ in range(n)]; o=[]
    for i in range(N):
        a=2*math.pi*i/N; j=(i/per)%n; q=l*(am[int(j)]*(1-j%1)+am[(int(j)+1)%n]*(j%1))
        o.append((cx+rx*math.cos(a)+q*math.cos((n+1)*a),cy+ry*math.sin(a)+q*math.sin((n+1)*a)))
    return o
def wool(cx,cy,rx,ry,n,l,F,seed,w=2.5,halo=True,curls=()):
    p=woolpts(cx,cy,rx,ry,n,l,seed); d=qpath(p); o=''
    o+=P(d,F['w'],stroke='#fff6df',stroke_width=F['halo']+4,stroke_linejoin='round')+P(d,F['w'],stroke=F['w'],stroke_width=1) if F['halo'] else P(d,F['w'])
    arc=lambda k,a0,a1,m:[(cx+rx*k*math.cos(a0+(a1-a0)*i/m),cy+ry*k*math.sin(a0+(a1-a0)*i/m)) for i in range(m+1)]
    if halo:
        o+=wash(arc(1.05,-.45,2.75,9)+[(x+rx*.1,y+ry*.12) for x,y in arc(.62,2.5,-.2,6)],F['sh'])
        o+=wash(arc(1.05,.1,2.0,6)+[(x+rx*.1,y+ry*.1) for x,y in arc(.8,1.8,.2,4)],F['sh2'],op=.8)
    n0=len(p); R=rnd(seed+5)
    oc=INK
    for j in range(4):
        a=n0*j//4; o+=pen([p[(a+i)%n0] for i in range(n0//4+2)],w*R.uniform(.9,1.25),oc,R,raw=True,lo=.6)
    if F['ln']!=INK:  # pale gouache scribble over dark wool
        for j in range(3): 
            a=int(n0*(.5+.17*j)); o+=pen([(cx+(x-cx)*.86,cy+(y-cy)*.86) for x,y in [p[(a+i)%n0] for i in range(int(n0*.15))]],w*.75,F['ln'],R,raw=True,lo=.5)
    for x,y,s in curls:
        q=[(x+s*(1-t*.105)*math.cos(t*.95+2.4),y+s*(1-t*.105)*math.sin(t*.95+2.4)) for t in range(8)]
        o+=pen(q,2.3,F['ln'],R,raw=True,lo=.4)
    return o
def head(x,y,s,rot,mood,F,sprig=True):
    R=rnd(3); o=''
    for d in(-1,1):   # sideways ears, like a moustache that got lost
        dr=3 if d<0 else -2
        e=[(d*7,-11),(d*15,-15+dr),(d*25,-10+dr),(d*28,-3+dr),(d*20,-3+dr),(d*10,-5)]
        o+=(P(qpath(cat(e,True,8)),F['face'],stroke='#fff6df',stroke_width=F['halo']) if F['halo'] else wash(e,F['face'],step=8))+wash([(d*12,-9),(d*18,-11+dr),(d*25,-6+dr),(d*18,-5.5+dr)],F['ear'],step=8)+loop(e,2.8,INK,6+d,2,5)
    k=[(-8.5,-14),(0,-17),(8.5,-14),(9.5,-4),(12,7),(10,16),(0,20),(-10,16),(-12,7),(-9.5,-4)]
    o+=wash(k,F['face'])+wash([(4,-15),(8.5,-13),(9.5,-4),(12,7),(10,16),(0,20),(-10,16),(-12,8),(-4,7),(4,5),(5,-4)],F['fs'],op=.55)
    o+=wash([(-9,9),(0,6),(9.5,9),(9,15),(0,18),(-9,15)],F['ear'],op=.6)+loop(k,3.1,INK,11,3,5)
    if mood!='chew':
        o+=dot(-5.2,-2.2,2.5,INK,2.9)+dot(5.4,-2.2,2.5,INK,2.9)+dot(-6,-3.2,.85,'#fff')+dot(4.6,-3.2,.85,'#fff')
    if mood=='thin':   # hungry, doubtful: one brow up
        o+=pen([(-9,-8),(-5.5,-10.4),(-2,-8.6)],2.3,INK,R)+pen([(2.6,-7),(5.6,-6.6),(9,-6.6)],2.5,INK,R)+pen([(-4,14.6),(1,13.2),(6,14.8)],2.4,INK,R)
    elif mood=='half':
        o+=pen([(-9,-6),(-5.5,-7.4),(-2,-6)],2.4,INK,R)+pen([(2.4,-8.8),(6,-10.6),(9,-8.4)],2.4,INK,R)+pen([(-5,13),(0,15),(5,13.4),(8,10.4)],2.4,INK,R)
    elif mood=='full':  # heavy lids, extremely pleased
        o+=dot(-5.2,-4.6,3.8,F['face'],2.6)+dot(5.4,-4.6,3.8,mix(F['face'],F['fs'],.3),2.6)+pen([(-9.8,-1.4),(-5.6,-2.8),(-1.4,-2.4)],2.9,INK,R,lo=.5)+pen([(1.4,-2.4),(5.8,-2.8),(10,-1.4)],2.9,INK,R,lo=.5)+pen([(3,-8.4),(6,-9.8),(9,-8)],2.1,INK,R)+pen([(-7.6,10.6),(-3,14.6),(3,14.8),(8.4,10)],2.6,INK,R)
    else:
        o+=pen([(-9,-3),(-5.4,-.6),(-1.8,-2.6)],2.8,INK,R)+pen([(1.8,-2.6),(5.4,-.6),(9,-3)],2.8,INK,R)
    o+=pen([(-4,7),(-2.6,8.8),(-1,8.4)],2.4,INK,R)+pen([(4,7),(2.6,8.8),(1,8.4)],2.4,INK,R)
    if sprig and mood in('half','full'):
        q=[(7,12),(14,13),(20,8)]; o+=pen(q,4.4,INK,R)+pen(q,2.4,'#8ccb45',R)
        for q in([(14,12.6),(17,16),(21,16)],): o+=pen(q,4.6,INK,R)+pen(q,2.6,'#8ccb45',R)
    fr=woolpts(.5,-16,8.5,4.6,7,2.1,9,6)   # a fringe that needs a trim
    o+=P(qpath(fr),F['w'])+pen(fr+fr[:2],2.3,INK,R,raw=True,lo=.6)
    if F['ln']!=INK: o+=pen([(-4,-16),(0,-19),(4,-16),(1,-14)],1.7,F['ln'],R)
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">{o}</g>'
def leg(pts,F,seed): 
    x,y=pts[-1]
    return limb(pts,4.8,F['leg'],seed,3,.85)+pen([(x-3.4,y-1.6),(x-.4,y-3),(x+3.2,y-1.4)],6.4,INK,rnd(seed),lo=.7)
HEADS=dict(thin=(36,41,1.08,-5),half=(29,47,1.1,-4),full=(27,50,1.13,-6))   # x, y, scale, tilt
def shade(rx): return wash(blob(54+4,89,rx,7,rnd(2),10,.05),INK,op=.34)
def tail(F,x,y,r):
    q=woolpts(x,y,5*r,6*r,6,1.6*r,4,6); return (P(qpath(q),F['sh'],stroke='#fff6df',stroke_width=F['halo']+1) if F['halo'] else P(qpath(q),F['sh']))+pen(q+q[:2],2.3,INK,rnd(1),raw=True,lo=.6)
# The sheep in three layers, back to front, so the app can move the head over the body.
def sheep_shadow(kind): return shade(dict(thin=33,half=40,full=45)[kind])
def sheep_body(F,kind):
    """Tail, legs and wool."""
    if kind=='thin':   # knock-kneed and all neck
        o=tail(F,81,52,.8)
        o+=leg([(54,62),(55,76),(53,88)],F,1)+leg([(76,62),(78,76),(75,87)],F,2)+leg([(46,62),(49,77),(45,91)],F,3)+leg([(68,64),(66,78),(69,91)],F,4)
        return o+wool(60,56,18.5,13,9,3.7,F,21,curls=((62,54,4.6),(72,58,3.6)))
    if kind=='half':
        o=tail(F,89,56,.95)
        o+=leg([(48,72),(49,88)],F,1)+leg([(76,72),(76,87)],F,2)+leg([(40,72),(41,91)],F,3)+leg([(67,72),(67,91)],F,4)
        return o+wool(58,52,26.5,21,11,4.5,F,22,curls=((66,44,5),(74,56,4.6),(58,60,4.4)))
    o=tail(F,97,56,1)
    o+=leg([(46,76),(46,89)],F,1)+leg([(74,76),(74,88)],F,2)+leg([(37,76),(37,92)],F,3)+leg([(64,76),(64,92)],F,4)
    return o+wool(56,44,36.5,30.5,14,4.8,F,23,curls=((58,24,5),(74,36,5.4),(82,52,5),(64,50,5),(54,66,4.6)))
def sheep_head(F,kind,shut=False):
    """The head for a size. Shut: the munching face, eyes closed and no sprig."""
    return head(*HEADS[kind],'chew' if shut else kind,F,not shut)
def sheep(F,kind):
    if kind in HEADS: return sheep_shadow(kind)+sheep_body(F,kind)+sheep_head(F,kind)
    o=shade(42)+tail(F,90,38,.95)
    o+=leg([(50,68),(52,88)],F,1)+leg([(78,66),(78,87)],F,2)+leg([(42,68),(44,91)],F,3)+leg([(69,68),(70,91)],F,4)
    o+=wool(62,47,26,21,11,4.5,F,24,curls=((70,38,5),(78,50,4.6),(60,52,4.4)))
    R=rnd(5); g=''
    for x,l in((10,-7),(16,-3),(23,1),(30,3),(36,8)): 
        q=[(x,95),(x+l*.4,88),(x+l,80)]; g+=pen(q,6,INK,R,press=.35)+pen(q,3.6,'#8ccb45',R,press=.35)
    q=[(37,79),(44,77),(47,72)]; g+=pen(q,4.6,INK,R)+pen(q,2.6,'#8ccb45',R)
    q=[(12,80),(5,79),(1,75)]; g+=pen(q,4.6,INK,R)+pen(q,2.6,'#8ccb45',R)
    return o+head(25,67,1.12,7,'chew',F,False)+g
RING='#ffd02e'
def ring():
    k=[(50+49*math.cos(a),84+12.5*math.sin(a)) for a in[2*math.pi*i/14 for i in range(14)]]
    s=cat(k,True,9); d=qpath(s)
    return P(d,'#ffe9a0',opacity='.45')+P(d,'none',stroke=INK,stroke_width=10)+P(d,'none',stroke=RING,stroke_width=6.6)+pen([(4,80.5),(16,75),(34,72.4)],1.8,'#fff6cf',rnd(1))
# ---------- assembly ----------
def sym(i,b): return f'<symbol id="ik-{i}" viewBox="0 0 100 100" overflow="visible">{b}</symbol>'
def use(i,x,y,s): return f'<use href="#ik-{i}" x="{f(x)}" y="{f(y)}" width="{f(s)}" height="{f(s)}"></use>'
def defs(d): return f'<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs>{d}</defs></svg>'
HF="'Caveat Brush','Kalam','Comic Sans MS',cursive"; BF="'Kalam','Patrick Hand','Comic Sans MS',cursive"
def page(name,title,H,inner):
    inner=merge(inner)
    s=f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat+Brush&family=Kalam:wght@700&display=swap">
<style>
body{{margin:0}}
</style>
</helmet>
<div style="width: 390px; height: {H}px; box-sizing: border-box; overflow: hidden; position: relative; background: #cfe6df; color: {INK}; font-family: {BF}; font-weight: 700">{inner}</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":390,"height":{H}}}}}'>
class Component extends DCLogic {{ renderVals() {{ return {{}}; }} }}
</script>
</body>
</html>
'''
    open(os.path.join(OUT,name+'.dc.html'),'w').write(s); print(name,len(s)//1024,'KB')
def band(R,y0,y1,c,amp=5,edge=None,op=None,n=8,ew=2.4):
    top=[(-20+430*i/n,y0+R.uniform(-amp,amp)) for i in range(n+1)]
    s=cat(top,step=24); d=f'M-20 {f(y1)}L'+' '.join(f'{f(x)} {f(y)}' for x,y in s[:1])
    for i in range(1,len(s)-1): d+=f'Q{f(s[i][0])} {f(s[i][1])} {f((s[i][0]+s[i+1][0])/2)} {f((s[i][1]+s[i+1][1])/2)}'
    d+=f'L410 {f(s[-1][1])}L410 {f(y1)}Z'; a={}
    if op:a['opacity']=op
    o=P(d,c,**a)
    if edge: o+=pen([(x,y+1) for x,y in s],ew*2,edge,R,raw=True,lo=.6)
    return o,s
def tree(x,y,h,R,c='#3f7d74'):
    o=wash(blob(x+1,y-h*.66,h*.36,h*.36,R,9,.14),c,'#275a58',1.4,op=.95)+wash(blob(x-h*.1,y-h*.76,h*.2,h*.17,R,8,.14),'#86bba2',op=.9)
    o+=pen([(x,y+1),(x+.4,y-h*.3),(x-.5,y-h*.62)],2.4,INK,R)+pen([(x,y-h*.4),(x+h*.12,y-h*.58)],1.3,INK,R)
    w=woolpts(x,y-h*.66,h*.34,h*.33,9,h*.05,int(x),6); return o+pen(w,1.4,INK,R,raw=True,lo=.5)
def cloud(x,y,w,R):
    h=w*.17; k=[(x-w,y),(x-w*.8,y-h*.9),(x-w*.45,y-h),(x-w*.2,y-h*2),(x+w*.12,y-h*2),(x+w*.35,y-h*1.1),(x+w*.7,y-h*1.2),(x+w,y),(x+w*.5,y+h*.5),(x-w*.5,y+h*.4)]
    return wash(k,'#fffaf0',op=.95)+wash([(x-w*.8,y+h*.1),(x-w*.2,y-h*.5),(x+w*.4,y-h*.2),(x+w*.9,y),(x+w*.4,y+h*.4),(x-w*.4,y+h*.3)],'#f3c9b4',op=.55)
def scenery(H,h0,sunx=322):
    """Dawn: glazes of transparent wash, then ranges of hills."""
    R=rnd(77); g=lambda k,c,op:wash(k,c,op=op,step=34); o=f'<path d="M0 0H390V{h0+60}H0Z" fill="#d3ebe6"></path>'
    o+=g([(-20,-20),(200,-20),(420,-20),(420,44),(330,62),(220,40),(120,66),(-20,52)],'#8cc9cb',.75)+g([(-20,-20),(180,-20),(420,-20),(410,12),(260,26),(130,10),(-20,24)],'#5fb0b8',.55)
    o+=g([(-20,82),(90,96),(180,78),(290,92),(420,70),(420,240),(-20,240)],'#fde0a2',.95)+g([(-20,124),(70,112),(190,128),(260,108),(420,104),(420,240),(-20,240)],'#fdb98a',.75)+g([(-20,150),(150,142),(270,134),(420,130),(420,240),(-20,240)],'#f99a7c',.5)
    o+=cloud(226,78,52,R)+cloud(92,148,60,R)+cloud(384,100,34,R)
    for x,y,q in((252,30,1),(266,38,.7)): o+=pen([(x-7*q,y-2*q),(x-3*q,y-4*q),(x,y)],2.2*q,INK,R,3)+pen([(x,y),(x+3.6*q,y-4.4*q),(x+8*q,y-3*q)],2.2*q,INK,R,3)
    o+=wash(blob(sunx,h0-32,43,41,R,14,.05),'#fff0ae',op=.85)+wash(blob(sunx,h0-32,29,29,R,12,.03),'#ffd23f','#f0952b',2.6)+loop(blob(sunx,h0-32,30,30,R,12,.02),2.3,INK,8,3,9)
    for i in range(9):
        a=math.pi*(1.02+i*.12); u,v=math.cos(a),math.sin(a); l=8 if i%2 else 13; o+=pen([(sunx+36*u,h0-32+36*v),(sunx+(36+l/2)*u+.5,h0-32+(36+l/2)*v),(sunx+(36+l)*u,h0-32+(36+l)*v)],2,INK,R)
    o+=band(R,h0-14,h0+60,'#a3c9cf',9,'#6f9fae',ew=1.6)[0]
    o+=wash([(40,h0-10),(110,h0-20),(190,h0-6),(150,h0+12),(60,h0+10)],'#7fb0bd',op=.6,step=20)
    b,s=band(R,h0+4,h0+80,'#63a598',7,'#3a7a7a',n=7,ew=1.8); o+=b
    for x,y,a,q,c in((92,h0+16,44,8,'#a9cf7a'),(270,h0+18,50,8,'#f0d070'),(180,h0+20,34,6,'#3f8a82')): o+=wash(blob(x,y,a,q,R,8,.14),c,op=.75)
    o+=pen(s[1:len(s)//2],2,INK,R,raw=True)+pen(s[len(s)//2:-1],1.8,INK,R,raw=True)
    return o,R
def rail(x1,y1,x2,y2,seed):
    R=rnd(seed); n=5; pts=[(x1+(x2-x1)*i/n+(R.uniform(-1,1) if x1==x2 else 0),y1+(y2-y1)*i/n+(R.uniform(-1,1) if y1==y2 else 0)) for i in range(n+1)]
    o=limb(pts,6,'#c48a55',seed,2.6,.9,'#eec48f',24)
    return o
def post(x,y,h,seed,w=10):
    R=rnd(seed); a=w/2
    k=[(x-a,y),(x-a+R.uniform(-.6,.6),y-h*.5),(x-a+.4,y-h+2),(x-.5,y-h-1.5),(x+a-.4,y-h+1),(x+a+R.uniform(-.6,.6),y-h*.5),(x+a,y)]
    o=wash(k,'#c98f5a',step=12)+wash([(x+.6,y),(x+1,y-h+3),(x+a-.4,y-h+2),(x+a,y)],'#85502f',op=.9,step=14)+wash([(x-a+.8,y-2),(x-a+1,y-h+3),(x-a+3,y-h+2),(x-a+2.8,y-2)],'#f0c792',step=14)
    return o+loop(k,2.2,INK,seed,3,9)+pen([(x+.5,y-h*.75),(x-.4,y-h*.5),(x+.6,y-h*.25)],1.2,INK,R)
def foot(x,y,seed,c=None): 
    R=rnd(seed); return ''.join(scrib(x+d,y+1.5,.62,INK,R,3) for d in(-4,5))
def bird(x,y):
    """A robin with opinions, on the fence."""
    R=rnd(2); b=[(x-9,y-8),(x-6,y-15),(x,y-17),(x+5,y-13),(x+12,y-6),(x+6,y-1),(x-3,y),(x-8,y-3)]
    o=pen([(x-1,y-1),(x-1.4,y+4)],1.6,INK,R)+pen([(x+3,y-1),(x+3,y+4)],1.6,INK,R)
    o+=wash(b,'#9a7350',step=7)+wash([(x-9,y-8),(x-6,y-13),(x-2,y-11),(x-1,y-5),(x-4,y-1),(x-8,y-3)],'#ee5a36',step=7)
    o+=pen([(x+10,y-6),(x+15,y-7),(x+20,y-10)],3.4,INK,R)+loop(b,1.7,INK,4,3,5)+pen([(x+1,y-9),(x+6,y-5),(x+10,y-6)],1.5,INK,R)
    return o+dot(x-4,y-13.4,1.1,INK)+pen([(x-8.6,y-12),(x-12.5,y-10.6)],2.4,INK,R)
def star(R,c='#ffcf33'):
    k=[]
    for i in range(10):
        a=-math.pi/2+i*math.pi/5+.06; r=(8.4 if i%2==0 else 4)*R.uniform(.95,1.05); k.append((10+r*math.cos(a),10+r*math.sin(a)))
    d='M'+'L'.join(f'{f(x)} {f(y)}' for x,y in k)+'Z'
    o=P(d,c,stroke=c,stroke_width=1,stroke_linejoin='round')
    for i in range(0,10,2): o+=pen([k[i-1],k[i],k[i]],1.4,INK,R,raw=True,lo=.6)+pen([k[i],k[i+1]],1.6,INK,R,lo=.6)
    return f'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" style="display:block">{o}</svg>'
def label(w,h,c,c2,edge,seed):
    """A washed label with a pen edge, for buttons."""
    R=rnd(seed); k=[]; r=9
    for a,b,n in(((r,3),(w-r,3),5),((w-3,r),(w-3,h-r),2),((w-r,h-3),(r,h-3),5),((3,h-r),(3,r),2)):
        for i in range(n+1): k.append((a[0]+(b[0]-a[0])*i/n+R.uniform(-.8,.8),a[1]+(b[1]-a[1])*i/n+R.uniform(-.8,.8)))
    o=wash([(x+2,y+3) for x,y in k],INK,op=.3,step=26)+wash(k,c,edge,3,step=26,eo=.9)
    o+=wash([(6,h*.62),(w*.3,h*.7),(w*.6,h*.58),(w-6,h*.66),(w-7,h-7),(w*.5,h-6),(8,h-6)],c2,op=.75,step=30)
    return f'<svg aria-hidden="true" width="{w}" height="{h}" viewBox="0 0 {w} {h}" style="position:absolute;left:0;top:0;overflow:visible">{o}{loop(k,2.9,INK,seed,4,20)}</svg>'
def button(x,y,w,h,t,c,c2,e,seed,size,icon=''):
    return f'<button type="button" style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;margin:0;padding:0;border:0;background:none;color:{INK};font-family:{HF};font-size:{size}px;line-height:1;cursor:pointer">{label(w,h,c,c2,e,seed)}<span style="position:relative;display:flex;align-items:center;justify-content:center;gap:9px">{icon}<span>{t}</span></span></button>'
ROWS=['...S#f','..sg.g','g#fg#G','.ggm.g','.ggg.G','.gGg.g','...g..']
def box(x,y,w,h,r=4):
    return [(x+r,y),(x+w/2,y),(x+w-r,y),(x+w,y+r),(x+w,y+h/2),(x+w,y+h-r),(x+w-r,y+h),(x+w/2,y+h),(x+r,y+h),(x,y+h-r),(x,y+h/2),(x,y+r)]
def play():
    C=57; X=24; Y=214; b=Y+7*C
    d=''.join(sym(f'g{i}',grass(S,30+i)) for i in range(3))+''.join(sym(f't{i}',tall(S,60+i)) for i in range(2))
    d+=''.join(sym(f's{i}',soil(S,i+1,e)) for i,e in enumerate(('','hoof','','stub')))+sym('r0',rock())+sym('r1',rock(1))+sym('m',mud())+sym('f',bed())
    d+=sym('thin',sheep(FL['classic'],'thin'))+sym('full',sheep(FL['classic'],'full'))+sym('ring',ring())
    d+=''.join(sym(f'p{i}',post(50,50,33,100+i,10.5)+foot(50,50,i)) for i in range(3)); pu=lambda i,x,y:use(f'p{i}',x-50,y-50,100)
    H=844; h0=168; o,R=scenery(H,h0)
    for x,y,h in((20,186,30),(46,189,22),(196,184,20),(214,186,27),(376,190,26)): o+=tree(x,y,h,R)
    o+=band(R,186,H,'#8cc4a4',3,'#5d9f88')[0]
    o+=wash([(-10,320),(120,300),(400,340),(410,560),(200,600),(-10,560)],'#7ab795',op=.6,step=60)
    o+=band(R,640,H,'#b9dcbb',5,op=.9)[0]
    o+=band(R,770,H,'#84c08f',9,'#549a78')[0]+band(R,806,H,'#57a07a',7,'#33795f')[0]
    for x,y,a,q,c in((70,652,90,22,'#93c9a4'),(330,676,80,30,'#93c9a4'),(190,742,120,26,'#d9ecc0'),(90,792,80,14,'#a9cf7a'),(300,796,70,12,'#a9cf7a'),(200,836,120,12,'#2f7f69')): o+=wash(blob(x,y,a,q,R,11,.12),c,op=.6,step=30)
    for x,y,s in((22,800,1.2),(70,826,1.5),(150,808,1),(214,832,1.6),(292,806,1.1),(350,828,1.5)): o+=scrib(x,y,s,'#123c33',R)
    for x,y in((104,818),(252,814),(322,824),(180,824)): o+=daisy(x,y,6.5,R)
    for x,y in((262,46),(282,52),(176,22)): pass
    B=''   # board
    B+=wash(box(4,Y-14,382,426),'#5d9b43','#2f6b3a',3,step=60)
    B+=wash(box(X-2,Y-2,346,403),S['gap'],step=60)
    for y in(Y-20,Y-9): B+=rail(4,y,386,y,int(y))
    for i in range(7): B+=pu(i%3,13+i*60.7,Y-1)
    for x in(9,381): B+=rail(x,Y+2,x,b+6,int(x))
    R2=rnd(4)
    for r,row in enumerate(ROWS):
        for c,k in enumerate(row):
            x,y=X+c*C,Y+r*C; si=(c*3+r*5+r*c)%4
            if k=='g': B+=use(f'g{(c+r*2)%3}',x,y,C)
            elif k=='G': B+=use(f't{r%2}',x,y,C)
            else:
                B+=use(f's{si if k=="." else 0}',x,y,C)
                if k=='#': B+=use('r0' if r==0 else 'r1' if c==1 else 'r0',x,y,C)
                if k in'mf': B+=use(k,x,y,C)
        for c,k in enumerate(row):
            x,y=X+c*C,Y+r*C
            if k=='S': B+=use('ring',x,y,C)+use('full',x-1,y-2,C)
            if k=='s': B+=use('thin',x,y,C)
    for i in range(1,4):
        for x in(10,380): B+=pu((i+(x>99))%3,x,Y+i*103)
    for y in(b+9,b+20): B+=rail(4,y,386,y,int(y))
    for i in range(7): B+=pu((i+1)%3,13+i*60.7,b+29)
    B+=bird(256,Y-32)
    body=defs(d)+f'<svg aria-hidden="true" width="390" height="{H}" viewBox="0 0 390 {H}" style="position:absolute;left:0;top:0">{o}'
    body+=swipe(8,45,222,34)
    body+='</svg>'
    body+=f'<svg role="img" aria-label="Field 97: a fenced board, 6 columns by 7 rows, with grass, tall grass, soil, three rocks, mud, two flowerbeds and two sheep. The rounder sheep in row 1 is selected." width="390" height="{H}" viewBox="0 0 390 {H}" style="position:absolute;left:0;top:0">{B}</svg>'
    body+=f'<h1 style="position:absolute;left:20px;top:14px;margin:0;font-family:{HF};font-weight:400;font-size:46px;line-height:56px;white-space:nowrap">Lamb Chomp</h1>'
    body+=button(286,20,88,46,'Field 97','#fff8e6','#dcebe4','#9cc4c4',5,21)
    n=lambda v,t:f'<span><span style="font-family:{HF};font-weight:400;font-size:29px;line-height:30px">{v}</span> {t}</span>'
    body+=f'<div style="position:absolute;left:20px;top:80px;display:flex;gap:20px;align-items:baseline;font-size:17px;line-height:30px">{n(3,"moves")}{n(15,"shepherd’s best")}</div>'
    R=rnd(6); st=lambda k:''.join(star(R) for _ in range(k))
    body+=f'<div role="img" aria-label="3 stars up to 18, 2 stars up to 21" style="position:absolute;left:18px;top:114px;display:flex;align-items:center;font-size:15px;line-height:22px">{st(3)}<span style="padding:3px 18px 0 6px">up to 18</span>{st(2)}<span style="padding:3px 0 0 6px">up to 21</span></div>'
    body+='<p style="position:absolute;left:0;right:0;top:657px;margin:0;text-align:center;font-size:17px;line-height:26px">Tap a sheep to choose it, then swipe.</p>'
    ic=lambda *q:'<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" style="display:block">'+''.join(pen(x,3.4,INK,rnd(4),4,.5) for x in q)+'</svg>'
    un=ic([(4,9),(12,8),(19,11),(18,18),(10,20)],[(9,3.5),(6,6),(3.5,9)],[(3.5,9),(6.5,12),(10,14)])
    re=ic([(18.5,7),(12,4),(5,8),(5,16),(12,20.5),(19,16.5),(20,13)],[(19.6,2),(19.4,5),(19,8)],[(19,8),(16,8.4),(12.6,8)])
    body+=button(24,696,164,58,'Undo','#ffd23f','#f7b82e','#dc8f1d',8,27,un)+button(202,696,164,58,'Restart','#fff8e6','#dcebe4','#9cc4c4',9,27,re)
    page('Ink','Lamb Chomp, ink and wash',H,body)
def swipe(x,y,w,h):
    R=rnd(int(w)); o=''
    for i in range(5):
        t=i/4-.5; a=x+R.uniform(0,9); b=x+w-R.uniform(-6,12); yy=y+t*h*.82
        o+=pen([(a,yy+1.5),(x+w*.33,yy-1.4),(x+w*.68,yy+1),(b,yy-1.6)],h*.36,'#ffd23f',R,18,lo=.5)
    return o+wash([(x+10,y+h*.18),(x+w*.4,y+h*.3),(x+w*.8,y+h*.12),(x+w-12,y+h*.36),(x+w*.5,y+h*.46),(x+14,y+h*.42)],'#f7a823',op=.6,step=24)
def gnd(w,y,h,p,seed,grass=False):
    R=rnd(seed); k=[(3,y+3),(w*.3,y),(w*.7,y+2),(w-3,y+3),(w-1,y+h*.6),(w-6,y+h-2),(w*.6,y+h),(w*.3,y+h-1),(5,y+h-1),(1,y+h*.5)]
    a,b,e=(p['g'],p['g2'],p['gd']) if grass else (p['s'],p['s2'],p['si'])
    o=wash(k,a,e,2.2,step=26,eo=.6)+wash([(5,y+h*.6),(w*.3,y+h*.5),(w*.7,y+h*.66),(w-5,y+h*.55),(w-7,y+h-3),(w*.5,y+h-1),(7,y+h-2)],b,op=.6,step=30)
    if not grass:
        for _ in range(int(w/9)): o+=dot(R.uniform(8,w-8),R.uniform(y+6,y+h-5),R.uniform(.7,1.3),p['si'],op='.75')
    return o
def fences():
    g=lambda s:gnd(112,46,24,S,s,True)
    t=g(1)+rail(3,24,109,24,3)+rail(3,39,109,39,5)
    for x in(18,56,94): t+=post(x,57,46,x,12)+foot(x,57,x)
    w=g(2)
    for y in(28,44): w+=limb([(3,y),(40,y-.5),(75,y+.6),(109,y)],5,'#e3ebee',y,2.4,.9,None,24)
    for i in range(8):
        x=9+i*13.4; h=rnd(i).uniform(-1.5,1.5); k=[(x-4.6,58),(x-4.6,40),(x-4.4,21+h),(x,13+h),(x+4.4,21+h),(x+4.6,40),(x+4.6,58)]
        d='M'+'L'.join(f'{f(a)} {f(b)}' for a,b in k)+'Z'
        w+=P(d,'#fffdf4')+P(f'M{f(x+.8)} 58L{f(x+1)} {f(17+h)}L{f(x+4.4)} {f(21+h)}L{f(x+4.6)} 58Z','#a9c0cf')
        w+=pen(k[:4],2.1,INK,rnd(i),12)+pen(k[3:],2.4,INK,rnd(i+9),12)+pen([(x-4.6,57.6),(x,58.4),(x+4.6,57.6)],1.6,INK,rnd(i))
        if i%2: w+=scrib(x+6,61,.6,INK,rnd(i),3)
    R=rnd(9); h=g(3)
    for x in(20,45,70,94): h+=limb([(x,60),(x+1,50),(x-1,42)],4,'#85502f',x)
    q=woolpts(56,34,46,15,17,3.6,31,6)
    h+=P(qpath(q),'#3f8a3c')+wash([(12,40),(50,36),(100,32),(104,42),(92,51),(56,53),(20,51)],'#1f5c34',op=.9)+wash([(16,28),(36,20),(66,21),(74,26),(48,30),(24,34)],'#8ccb45',op=.9)+pen(q+q[:3],2.5,INK,R,raw=True,lo=.6)
    for x,y in((36,32),(62,30),(86,34),(28,46),(72,47),(48,45)): h+=pen(woolpts(x,y,4,2.6,3,1.6,int(x),7)[:15],1.4,INK,R,raw=True)
    for x,y in((18,33),(47,25),(60,42),(80,24),(98,38)): h+=daisy(x,y,6.8,R)
    for x,y in((32,41),(70,34),(90,45),(34,24),(8,42)): h+=dot(x,y,3.2,INK)+dot(x,y,2.4,'#e8402f')+dot(x-.8,y-.9,.7,'#fff')
    return t,w,h
def parts():
    H=1180; d=''; T=[]
    for k,p,s in(('su',SUMMER,30),('au',AUTUMN,30),('mo',MOON,30)): d+=sym(k+'g',grass(p,s))+sym(k+'t',tall(p,60))+sym(k+'s',soil(p,1))+(sym(k+'g1',grass(p,s+1))+sym(k+'s1',soil(p,2,'hoof')))
    d+=sym('rock',rock())+sym('mud',mud())+sym('bed',bed())+sym('bad',bed(True))
    for k in('thin','half','full','chew'): d+=sym('c-'+k,sheep(FL['classic'],k))
    d+=sym('b-half',sheep(FL['black'],'half'))+sym('d-half',sheep(FL['gold'],'half'))
    R=rnd(21); o=band(R,60,H,'#dbe4c8',9,op=.9)[0]+band(R,322,H,'#f9dcb0',9,op=.9)[0]+band(R,528,H,'#fbcfa4',9,op=.8)[0]+band(R,732,H,'#c4dfd2',5,'#a3cbc6')[0]+band(R,912,H,'#a3d0c0',5,'#7fb5ab')[0]
    o+=band(R,1138,H,'#6fa8a0',6,'#4c8786')[0]+band(R,1156,H,'#57a07a',5,'#33795f')[0]
    for x,y,s in((24,1168,1.1),(120,1174,1.3),(214,1170,1),(300,1174,1.3),(366,1168,1.1)): o+=scrib(x,y,s,'#123c33',R)
    def headg(t,y,w):
        nonlocal o
        o+=swipe(10,y+20,w+8,24)
        T.append(f'<h2 style="position:absolute;left:20px;top:{y}px;margin:0;font-family:{HF};font-weight:400;font-size:29px;line-height:38px">{t}</h2>')
    def lab(t,cx,y,w=112): T.append(f'<div style="position:absolute;left:{f(cx-w/2)}px;top:{y}px;width:{w}px;text-align:center;font-size:15px;line-height:18px">{t}</div>')
    headg('Tiles',14,72)
    L=[('sug','Grass'),('sut','Tall grass'),('sus','Soil'),('rock','Rock'),('mud','Mud'),('bed','Flowerbed'),('bad','Trampled flowerbed')]
    for i,(k,t) in enumerate(L):
        r=i//4; n=3 if r else 4; pitch=112 if r else 91; cx=195+(i%4-(n-1)/2)*pitch; y=68+r*116
        if i>2: o+=use('sus',cx-40,y,80)
        o+=use(k,cx-40,y,80); lab(t,cx,y+86,91 if not r else 112)
    headg('The sheep',332,122)
    o+=f'<g transform="translate(10 418)">{gnd(370,0,54,S,5)}</g>'
    for i,(k,t) in enumerate((('thin','Thin'),('half','Half full'),('full','Full'),('chew','Chewing'))): cx=195+(i-1.5)*93; o+=use('c-'+k,cx-41,376,82); lab(t,cx,482,88)
    headg('Fleeces',540,98)
    o+=f'<g transform="translate(10 626)">{gnd(370,0,54,S,6)}</g>'
    for i,(k,t) in enumerate((('c','Classic Wool'),('b','Black Sheep'),('d','Golden Fleece'))): cx=195+(i-1)*120; o+=use(k+'-half',cx-50,572,96); lab(t,cx,690)
    headg('Fences',752,90)
    for i,(s,t) in enumerate(zip(fences(),('Timber Rail','White Picket','Hawthorn Hedge'))): cx=195+(i-1)*122; o+=f'<g transform="translate({cx-56} 790)">{s}</g>'; lab(t,cx,867,120)
    headg('Paddocks',930,118)
    for i,(n,t) in enumerate((('su','Summer Pasture'),('au','Autumn Field'),('mo','Moonlit Pasture'))):
        p=(SUMMER,AUTUMN,MOON)[i]; cx=195+(i-1)*122; x=cx-57; y=988
        o+=wash(box(x-3,y-3,120,82),p['gap'],p['s2'],1.4,step=30)
        for j,k in enumerate(('g','s','g1','s1','g','t')): o+=use(n+k,x+j%3*38,y+j//3*38,38)
        lab(t,cx,1076,122)
    page('InkParts','Lamb Chomp, ink and wash parts',H,defs(d)+f'<svg aria-hidden="true" width="390" height="{H}" viewBox="0 0 390 {H}" style="position:absolute;left:0;top:0">{o}</svg>'+''.join(T))
if __name__=='__main__': play(); parts()
