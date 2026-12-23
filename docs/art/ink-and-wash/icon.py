"""Ink and wash: the app icon, the Android and web icons, and the splash picture.

The icon and its parts are drawn 100 units wide. Each exported drawing scales them to points on its own
canvas (scripts/iconArt.ts). No dependencies but ink_gen.py."""
import math, re
from ink_gen import FL, INK, P, blob, cat, f, loop, pen, rnd, scrib, sheep, head, wash, wool

F=FL['classic']
PALE=dict(F,sh='#dbe4ea',sh2='#b9cbdc')   # paler shade in the big fleece: few lines, so it stays clean at 29 px
YELLOW,YELLOW_LOW,YELLOW_HIGH='#ffd23f','#f7b82e','#ffe68a'
HEAD=(48,52,1.38,-5)   # x, y, scale, tilt
ICON,ANDROID,FAVICON=512,216,96   # canvas sides in points
FAVICON_CORNER=21

def scale(b,x,y,s): return f'<g transform="translate({x} {y}) scale({s})">{b}</g>'
def rect(c): return P('M-5 -5H105V105H-5Z',c)
# ---------- parts of the icon, 100 units wide ----------
def paint(R,base,low,high):
    """The background: a flat wash, darker low down, with one pale bloom."""
    o=rect(base)+wash([(-20,64),(20,58),(55,66),(90,57),(120,62),(120,130),(-20,130)],low,op=.9,step=20)
    return o+wash(blob(30,20,34,16,R,9,.12),high,op=.8)
def sunny(R): return paint(R,YELLOW,YELLOW_LOW,YELLOW_HIGH)
def night(R): return paint(R,'#1d2b45','#16203a','#31456b')
def face():
    """The head in front of a big, plain fleece."""
    return scale(wool(0,0,26.5,24.5,10,5,PALE,23,w=2.1,curls=()),49,50,1.49)+head(*HEAD,'half',F)
def meadow(R,y,g='#7fc043'):
    s=cat([(-12,y+2),(15,y-1),(40,y+1.5),(65,y-1),(90,y+1),(112,y)],step=10); d='M-12 112L'+' L'.join(f'{f(a)} {f(b)}' for a,b in s)+'L112 112Z'
    return P(d,g)+wash([(-12,y+12),(30,y+9),(70,y+14),(112,y+9),(112,115),(-12,115)],'#58a02f',op=.7,step=16)+pen(s,2.6,INK,R,raw=True,lo=.8)
def mound():
    """A strip of turf for the splash sheep to stand on."""
    R=rnd(14); k=[(-10,91),(8,82),(35,79),(65,79),(92,82),(112,91),(96,100),(60,104),(30,104),(4,100)]
    o=wash(k,'#7fc043','#2f7430',2)+wash([(-4,94),(30,92),(70,95),(106,92),(94,99),(60,102.5),(30,102.5),(6,99)],'#58a02f',op=.6)+loop(k,2.2,INK,4,4)
    for x,y,s in((0,95,.7),(28,101,.7),(82,99,.75),(100,94,.6)): o+=scrib(x,y,s,'#164226',R)
    return o
def grey(svg):
    """Every colour as the grey of the same brightness."""
    def g(m):
        r,gg,b=[int(m.group(1)[i:i+2],16) for i in(0,2,4)]; v=round(.2126*r+.7152*gg+.0722*b); return '#%02x%02x%02x'%(v,v,v)
    return re.sub(r'#([0-9a-fA-F]{6})\b',g,svg)
# ---------- whole drawings, 100 units wide ----------
def icon():
    R=rnd(6); return sunny(R)+face()+meadow(R,92)   # one R: the grass goes on where the background stopped
def icon_dark(): return night(rnd(6))+face()+meadow(rnd(6),92,'#3f8f5a')
def icon_tinted(): return rect('#000000')+grey(face())
def splash(): return mound()+sheep(F,'full')
# ---------- the same on their canvases, in points ----------
def on_android(b):
    """A launcher shows the middle 72 of 108 dp, so the icon fills that much."""
    return scale(b,ANDROID/6,ANDROID/6,ANDROID/150)
LINE_TONES={INK:'#ffffff',F['face']:'#4a4a4a',F['fs']:'#5c5c5c',F['ear']:'#6e6e6e'}
def line_mask():
    """The face as a line drawing: how solid each part is, from white (solid) to black (clear)."""
    return re.sub(r'#[0-9a-fA-F]{6}\b',lambda m:LINE_TONES.get(m.group(0),'#000000'),face())
def monochrome():
    """Solid ink lines, a faint face and clear wool. Android colours it."""
    a=ANDROID; box=f'x="0" y="0" width="{a}" height="{a}"'
    return f'<mask id="icon-monochrome" maskUnits="userSpaceOnUse" {box}>{on_android(line_mask())}</mask><rect {box} fill="#ffffff" mask="url(#icon-monochrome)"></rect>'
def favicon():
    a=FAVICON; r=f'<clipPath id="icon-favicon"><rect width="{a}" height="{a}" rx="{FAVICON_CORNER}"></rect></clipPath>'
    return r+f'<g clip-path="url(#icon-favicon)">{scale(icon(),0,0,a/100)}</g>'
def pictures():
    return {'icon':scale(icon(),0,0,ICON/100),'icon-dark':scale(icon_dark(),0,0,ICON/100),'icon-tinted':scale(icon_tinted(),0,0,ICON/100),
        'android-background':scale(sunny(rnd(6)),0,0,ANDROID/100),'android-foreground':on_android(face()),'android-monochrome':monochrome(),
        'splash':scale(splash(),45,50,1.9),'favicon':favicon()}
def eyes():
    """Centre of each eye in % of the icon. The numbers are where head() puts them."""
    x,y,s,tilt=HEAD; c,n=math.cos(math.radians(tilt)),math.sin(math.radians(tilt))
    return [[round(x+s*(a*c-b*n),2),round(y+s*(a*n+b*c),2)] for a,b in((-5.2,-2.2),(5.4,-2.2))]
EYE_RADIUS=round(2.5*HEAD[2],2)
