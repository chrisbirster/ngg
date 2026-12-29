"""Draw NGG's three silent shorts from scratch. Run from project root with Pillow and ffmpeg."""
from math import pi, sin, cos, sqrt, exp, tau
from random import Random
from subprocess import Popen, PIPE
from pathlib import Path
from PIL import Image, ImageDraw, ImageColor

W, H, FPS = 384, 216, 20
# Each story draws one frame at a time. The global drawing target can also point
# at a transparent sprite layer for the roadster during its airborne arc.
frame: Image.Image
D: ImageDraw.ImageDraw
INK = '#190f34'
WH = '#fffee5'
GOLD = '#ffd13d'
PINK = '#ff4081'
ICY = '#7cfff6'
OUT = Path(__file__).resolve().parents[2] / 'arcade' / 'public' / 'shorts'


def mix(a, b, p):
    return a+(b-a)*p


def clip(p):
    return max(0, min(1, p))


def ease(a, b, t):
    t = clip((t-a)/(b-a))
    return t*t*(3-2*t)


def blend(c1, c2, p):
    return tuple(round(mix(a, b, p)) for a, b in zip(ImageColor.getrgb(c1), ImageColor.getrgb(c2)))


def path(points):
    return [(round(x), round(y)) for x, y in points]


def line(points, color=INK, width=1):
    D.line(path(points), fill=color, width=width, joint='curve')


def poly(points, color, stroke=None, width=1):
    D.polygon(path(points), fill=color, outline=stroke, width=width)


def box(x, y, r, b, color, stroke=None, width=1):
    D.rectangle(path([(min(x, r), min(y, b)), (max(x, r), max(y, b))]), fill=color, outline=stroke, width=width)


def oval(x, y, rx, ry, color, stroke=None, width=1):
    D.ellipse(path([(x-rx, y-ry), (x+rx, y+ry)]), fill=color, outline=stroke, width=width)


def circle(x, y, r, color, stroke=None, width=1):
    oval(x, y, r, r, color, stroke, width)


def gradient(*stops):
    for (a, c1), (b, c2) in zip(stops, stops[1:]):
        for y in range(a, b):
            line([(0, y), (W, y)], blend(c1, c2, (y-a)/(b-a)))


def spark(x, y, r=4, color=WH):
    if r <= 0:
        return
    line([(x-r*.65, y), (x+r*.65, y)], color)
    line([(x, y-r), (x, y+r)], color)
    if r > 4:
        circle(x, y, r*.28, color)


def stars(t):
    rng = Random(4595)
    for i in range(96):
        x, y = rng.random()*W, rng.random()*114
        spark(x, y, max(0, ((i%5 == 1)*5+1)*(.56+.43*sin(4*t+i))), [ICY, WH, '#f7afda'][i%3])


def heart(x, y, s):
    poly([(x+dx*s, y+dy*s) for dx, dy in [(0, -2), (-2, -4), (-5, -4), (-7, -2), (-7, 0), (0, 7), (7, 0), (7, -2), (5, -4), (2, -4)]], PINK, INK)
    line([(x-5*s, y-s), (x-4*s, y-2*s), (x-3*s, y-2*s)], WH)


def skyline(y, t, distance=0):
    rng = Random(342+distance)
    x = 0
    while x < W:
        w = rng.randint(8, 24)
        top = y-rng.randint(15, 58)
        base = ['#40246e', '#231c4a'][distance]
        box(x, top, x+w, y, base)
        if rng.random() < .55:
            box(x+2, top-4, x+w*.65, top, base)
            line([(x+4, top-4), (x+4, top-15)], base)
            if sin(t*3+x) > -.6:
                circle(x+4, top-15, 1, PINK)
        line([(x, top), (x, top+7)], '#b868da')
        for j in range(x+3, x+w-3, 5):
            for k in range(top+4, y-3, 6):
                if rng.random() < .5:
                    box(j, k, j+2, k+1, rng.choice(['#eb75c5', '#8499f4', '#ffc55b', '#7568aa']))
        x += w


def cat(x, y, t, fly=0, happy=False):
    # Tabby head center, tail curling behind and animated front paws
    x, y = round(x), round(y)
    fur = '#e99753'
    stripe = '#6d3440'
    light = '#ffc16d'
    cream = '#ffe9bc'
    tail = [(x-12-42*sin(i*.19), y+32+11*sin(i*.37)-i*2+sin(t*5-i*.6)*5) for i in range(13)]
    for i, (u, v) in enumerate(tail):
        circle(u, v, 7, INK)
    for i, (u, v) in enumerate(tail):
        circle(u, v, 4, fur if i//2%2 else stripe)
    oval(x, y+24, 25, 24, fur, INK, 3)
    oval(x+5, y+29, 13, 15, cream)
    for off in [-13, 13]:
        oval(x+off, y+42+fly*4, 10, 7, cream, INK, 2)
    for side in [-1, 1]:
        u = x+23*side
        v = y+28-fly*(27+4*side)+2*sin(t*5)
        line([(x+16*side, y+19), (u+9*side*fly, v)], INK, 14)
        line([(x+16*side, y+19), (u+9*side*fly, v)], light, 9)
        circle(u+9*side*fly, v, 7, cream, INK, 2)
    line([(x-21, y+18), (x+18, y+18)], '#d82d63', 7)
    circle(x+7, y+23, 5, GOLD, INK, 2)
    for side in [-1, 1]:
        tri = [(x+side*32, y-4), (x+side*29, y-35), (x+side*7, y-21)]
        poly(tri, fur, INK, 3)
        poly([(x+side*28, y-11), (x+side*27, y-28), (x+side*14, y-18)], '#ff8292')
    oval(x, y, 34, 24, light, INK, 3)
    for side in [-1, 1]:
        poly([(x+side*29, y-8), (x+side*29, y-19), (x+side*17, y-17)], light)
        for j in [0, 1]:
            poly([(x+side*(32-j*2), y-2+8*j), (x+side*(22-j*2), y+1+7*j), (x+side*(32-j*3), y+4+7*j)], stripe)
        poly([(x+side*16, y-19), (x+side*11, y-21), (x+side*10, y-10)], stripe)
    poly([(x-4, y-21), (x+4, y-21), (x, y-9)], stripe)
    oval(x+3, y+12, 18, 10, cream)
    for i in [-1, 1]:
        ex = x+4+12*i
        ey = y-2
        if happy:
            line([(ex-5, ey+3), (ex-2, ey-1), (ex+2, ey-1), (ex+4, ey+3)], INK, 3)
        elif sin(t*3.1) < -.988:
            line([(ex-5, ey), (ex+5, ey)], INK, 3)
        else:
            oval(ex, ey, 7, 9, INK)
            oval(ex, ey+1, 5, 6, GOLD)
            oval(ex+1, ey-2, 4, 6, INK)
            circle(ex+3, ey-4, 2, WH)
            circle(ex-2, ey+2, 1, WH)
        oval(x+21*i+3, y+7, 5, 2, '#ee7575')
        for n in [-1, 1]:
            line([(x+24*i, y+8+n*2), (x+38*i, y+10+n*5)], INK)
    poly([(x, y+6), (x+8, y+6), (x+4, y+10)], '#b74752', INK)
    line([(x-3, y+11), (x, y+13), (x+4, y+11), (x+8, y+13), (x+11, y+11)], INK, 2)


def fish(x, y, t):
    poly([(x-8, y), (x-25, y-10+3*sin(t*10)), (x-22, y+10+3*sin(t*10))], PINK, INK, 2)
    poly([(x-7, y-5), (x-1, y-15), (x+8, y-4)], PINK, INK, 2)
    oval(x, y, 16, 10, '#ff6243', INK, 2)
    oval(x+2, y+4, 11, 3, '#ffbc54')
    for a in [-7, -2]:
        line([(x+a, y-6), (x+a-1, y), (x+a+2, y+5)], WH, 3)
    circle(x+8, y-2, 4, WH)
    circle(x+9, y-2, 2, INK)
    for i in range(4):
        spark(x+24*cos(t*2+i*pi/2), y+17*sin(t*2+i*pi/2), 4+sin(7*t+i)*3)


def saucer(x, y, t):
    oval(x, y-2, 28, 24, '#27a3ca', INK, 3)
    oval(x-3, y-6, 22, 17, '#61e7e6')
    line([(x-19, y-12), (x-14, y-17), (x-10, y-19)], WH, 3)
    oval(x+4, y-6, 13, 14, '#b9f842', INK, 2)
    for d in [-1, 1]:
        oval(x+2+d*5, y-8, 2, 4, INK)
    oval(x, y+6, 42, 11, '#6444ae', INK, 3)
    oval(x, y+2, 42, 10, '#e8a5eb', INK, 2)
    oval(x, y+2, 31, 5, '#6f43b9')
    for i in range(6):
        u = (i*13+int(t*24))%78-39
        oval(x+u, y+4, 4, 3, [GOLD, ICY, '#ff6388'][i%3], INK)
    line([(x-12, y+14), (x+12, y+14)], ICY, 3)


def gravity(t):
    """Bongo vs. Gravity. A saucer makes the mistake of landing near a hungry cat."""
    gradient((0, '#181447'), (60, '#522893'), (115, '#d3549a'), (170, '#ffad86'))
    stars(t)
    circle(54, 41, 24, '#ce8afb')
    circle(54, 41, 21, '#ffd9ac')
    for xx, yy, r in [(43, 41, 4), (54, 27, 2), (57, 31, 1), (45, 55, 2), (62, 51, 5)]:
        circle(xx, yy, r, '#ffa88a')
    skyline(148, t)
    skyline(174, t, 1)
    box(0, 166, W, H, '#2b1843')
    box(0, 165, W, 173, '#672e6e', INK, 2)
    box(0, 165, W, 167, '#ec649c')
    for row in range(4):
        y = 176+row*12
        for k in range(11):
            x = 42*k-21*(row%2)
            box(x, y, x+40, y+9, '#452560')
            line([(x+3, y+2), (x+17, y+2)], '#693572')
    for x in [13, 358]:
        box(x, 126, x+9, 164, '#332659', INK, 2)
        box(x-4, 122, x+13, 130, '#9250a0', INK, 2)
        for i in range(4):
            u = ((t*.6+.25*i)%1)
            oval(x+4+6*sin(u*5), 118-32*u, 5+4*u, 4, '#bb84ea')
    lift = ease(3.5, 6.25, t)
    fall = clip((t-7.15)/1.7)
    bounce = (t-8.85)*8
    wobble = (6*abs(sin(bounce))*exp(-bounce*.5) if bounce > 0 else 0)
    swing = sin(t*4)
    x = 103+99*lift+22*ease(7.15, 8.8, t)
    y = 115-43*lift+43*fall**2+2*swing-wobble
    ux = 442-230*ease(.1, 2.7, t)-280*ease(7.1, 9.4, t)
    uy = 31+3*sin(4*t)-53*ease(7, 9.1, t)
    beam = ease(2.1, 3.25, t)*(1-ease(6.4, 7.2, t))
    if beam:
        with_overlay([(ux-11, uy+13), (ux+11, uy+13), (ux+56, uy+13+117*beam), (ux-109, uy+13+117*beam)], '#49fced', 104)
        for i in range(7):
            a = (i*.16-t*.6)%1
            oval(ux-25*a, uy+11+a*117*beam, 7+67*a, 3, None, ICY)
    saucer(ux, uy, t)
    oval(x, 164, 38-16*lift*(1-fall), 4, '#281130')
    cat(x, y, t, lift*(1-fall), t > 6.32)
    if t > 2.2 and t < 3.65:
        line([(x+43, y-43), (x+41, y-30)], INK, 7)
        line([(x+43, y-43), (x+41, y-30)], GOLD, 4)
        circle(x+40, y-22, 4, GOLD, INK, 2)
    if t > 2.4 and t < 9.75:
        a = ease(2.4, 3.45, t)
        fx = ux-8+10*sin(t*3)
        fy = uy+15+51*a
        q = ease(5.1, 6.3, t)
        fish(mix(fx, x+6, q), mix(fy, y+14, q), t)
    if t > 9.75:
        for i in range(5):
            q = clip((t-9.75-i*.1)/1.9)
            if q > 0:
                heart(x+(i-2)*23*q, y-22-(59+7*sin(i*9))*q, q*(1+i%2*.7))


def with_overlay(points, color, opacity):
    ImageDraw.Draw(frame, 'RGBA').polygon(path(points), fill=(*ImageColor.getrgb(color), opacity))


def palm(x, y, s):
    color = '#150f32'
    line([(x, y), (x-7*s, y-30*s), (x+7*s, y-74*s)], color, round(8*s))
    x, y = x+7*s, y-74*s
    for side in [-1, 1]:
        for j in range(3):
            points = [(x+side*s*(k*5-j*2), y+s*((3-j)*.78*k*k-(12-2*j)*k +6*j)) for k in range(9)]
            points = [(u, v+((k-4)**2-16)*.67*s) for k, (u, v) in enumerate(points)]
            poly(points+[(u, v+(11-k*.85)*s) for k, (u, v) in reversed(list(enumerate(points)))], color)
            for k, (u, v) in enumerate(points[2:-2]):
                line([(u, v), (u+side*4*s, v+(11-k)*s)], color, round(3*s))
    for i in [-7, 0, 5]:
        circle(x+i, y+5-abs(i), 5, color)


def car(x, y, t, nitro, jump):
    # Rear spoiler, glass roof, split trim and vented side panels.
    x, y = round(x), round(y)
    def p(*coords):
        return [(x+i, y+j) for i, j in coords]
    if nitro:
        for i in range(3):
            j = i*4
            n = (i+1)*14+9*sin(t*31+i)
            poly(p((-69, -11-j), (-76-n, -8-j), (-69, -6-j)), [PINK, '#fc9a29', GOLD][i])
            line(p((-69, -8-j), (-76-n*.64, -8-j)), WH, 2)
    poly(p((-58, -27), (-70, -41), (-55, -41), (-48, -27)), '#8b2584', INK, 2)
    box(x-78, y-44, x-49, y-40, '#ff558f', INK, 2)
    poly(p((-77, -29), (-52, -36), (-30, -53), (13, -53), (43, -34), (74, -27), (80, -17), (78, -6), (-72, -6), (-79, -17)), '#e01765', INK, 3)
    poly(p((-70, -27), (-48, -34), (41, -33), (75, -25), (65, -22), (-71, -22)), '#ff6da6')
    poly(p((-46, -34), (-29, -49), (12, -49), (36, -34)), '#218fa5', INK, 2)
    poly(p((-40, -37), (-27, -47), (2, -47), (-10, -37)), ICY)
    poly(p((7, -37), (18, -44), (29, -37)), '#7af8db')
    line(p((-14, -50), (-14, -35)), INK, 4)
    line(p((-64, -29), (49, -29)), WH, 2)
    line(p((26, -26), (26, -12), (-17, -12), (-22, -22)), INK)
    line(p((-12, -25), (-6, -25)), INK, 2)
    for i in range(3):
        line(p((-31+i*4, -23), (-29+i*4, -17)), INK, 2)
    box(x-77, y-24, x-67, y-20, GOLD, INK)
    poly(p((56, -25), (74, -25), (76, -20), (62, -20)), WH, INK)
    box(x+72, y-13, x+80, y-10, WH)
    box(x-70, y-12, x+69, y-8, '#631958')
    line(p((-28, -8), (24, -8)), ICY, 2)
    for k in [-48, 45]:
        a = x+k
        circle(a, y-9, 18, INK)
        circle(a, y-9, 14, '#53368b', ICY, 2)
        circle(a, y-9, 10, '#291655', PINK, 2)
        for j in range(5):
            r = t*20+j*tau/5
            line([(a, y-9), (a+8*cos(r), y-9+8*sin(r))], '#b937ab', 2)
        circle(a, y-9, 4, WH)
    if not jump:
        line(p((-56, 12), (62, 12)), '#e6368d', 2)


def overdrive(t):
    """Midnight Overdrive. A neon roadster clears the crates to reach the finish line."""
    global D
    gradient((0, '#241353'), (45, '#7d309d'), (79, '#fa5780'), (128, '#ffaa76'), (156, '#5f3c90'))
    stars(t)
    for i in range(-55, 56):
        w = sqrt(55*55-i*i)
        if i < -8 or i%8 > 1+(i+8)/18:
            line([(270-w, 73+i), (270+w, 73+i)], blend('#fff896', '#ff3c7b', (i+55)/110))
    for j in range(2):
        hills = [(x, 95+18*j+12*sin((x+12*j-t*5)*.064)+6*sin((x+t*.6)*.165)) for x in range(-8, 400, 4)]
        poly(hills+[(400, 140), (-8, 140)], ['#8c429c', '#452a7e'][j])
        line(hills, ['#fc80b7', '#9562dc'][j], 2)
    gradient((120, '#fc64a0'), (126, '#814ec2'), (148, '#3361ae'))
    for i in range(14):
        k = i*2+120
        a = 24*sin(t*3+i*912)
        line([(242+a, k), (295+a, k)], ['#ec87cb', '#ffad74'][i%2])
    for i in range(7):
        palm(232*i-(52*t+190), 147, .83 if i%2 else 1.07)
    box(0, 148, W, 160, '#28104f')
    box(0, 146, W, 148, '#9856c3')
    for i in range(12):
        a = i*36-int(180*t)%36
        box(a, 151, a+23, 155, '#ff3d84' if i%2 == 0 else '#743989')
    gradient((157, '#251b4c'), (H, '#421f69'))
    for i in range(8):
        a = 79*i-int(225*t)%79
        box(a, 198, a+46, 202, '#ea65a6')
        box(a+12, 163, a+40, 164, '#8b498a')
    line([(0, 209), (W, 209)], ICY, 2)
    x = -100+252*ease(0, 2, t)+12*sin(2*t)+344*ease(9.3, 11, t)
    j = clip((t-3.7)/3.2)
    flight = 4*j*(1-j)
    y = 176-97*flight+sin(t*9)+6*sin(16*(t-6.9))*exp(-max(0, t-6.9)*5)*(t > 6.9)
    # Sparkling star badge is picked up at the top of the jump.
    d = clip((t-4.7)/.62)
    u, v = 640-97*t, 56+3*sin(t*5)
    if t < 4.7:
        pts = [(u+sin(i*pi/5)*(21 if i%2 == 0 else 10), v-cos(i*pi/5)*(21 if i%2 == 0 else 10)) for i in range(10)]
        poly(pts, GOLD, INK, 2)
        line(pts[7:]+pts[:2], WH, 2)
        for s in [-1, 1]:
            oval(u+s*4, v, 1, 3, INK)
    for i in range(3):
        k = 148+235*(5.15-t)+i*41
        box(k-20, 145, k+19, 184, '#d43f55', INK, 2)
        box(k-16, 149, k+15, 180, '#691e59')
        for s in [-1, 1]:
            line([(k+s*12, 152), (k-s*12, 177)], '#f98a48', 4)
        box(k-19, 144, k+18, 148, GOLD)
    oval(x, 185, 78-23*flight, 5, '#141026')
    if t >= 4.7 and t < 10:
        for i in range(16):
            k = (i*.165+t*1.6)%1
            spark(x-67-k*144, y-19+30*sin(i*377+t*.2), 6*(1-k), [WH, ICY, GOLD][i%3])
    canvas = D
    layer = Image.new("RGBA", (W, H))
    D = ImageDraw.Draw(layer)
    car(x, y, t, t > 2.74 and t < 10.9, flight > 0)
    D = canvas
    torque = sin(j*tau)*14
    if torque:
        layer = layer.rotate(torque, center=(x, y-20))
    frame.paste(layer, mask=layer)
    if 0 < d < 1:
        for i in range(17):
            a = i*.38
            spark(x+94*d*cos(a), y-28+69*d*sin(a), 8*(1-d), [GOLD, WH, ICY][i%3])
    k = 150+230*(9.1-t)
    if -80 < k < 420:
        line([(k, 160), (k, 29)], INK, 6)
        circle(k, 26, 6, GOLD, INK, 2)
        for i in range(6):
            for j in range(4):
                a = k+i*10
                b = 34+j*10+4*sin(i+t*6)
                box(a, b, a+10, b+9, [INK, WH][(i+j)%2])
    if t > 9:
        rng = Random(222)
        for i in range(99):
            z = rng.uniform(0, 2)
            a = rng.randrange(-70, 420)+15*sin(t*3+i)
            b = ((t-9)*rng.uniform(120, 155)-80*z)%310-60
            line([(a, b), (a+3, b+5*sin(t*8+i))], rng.choice([PINK, GOLD, WH, ICY]), 3)


def cloud(x, y):
    for u, v, r in [(-25, 1, 9), (-14, -4, 13), (0, -7, 16), (10, -1, 12), (23, 2, 8)]:
        circle(x+u, y+v, r, WH)
    box(x-21, y, x+23, y+9, WH)
    line([(x-29, y+8), (x+31, y+8)], '#98e8ea', 2)


def bloom(x, y, s, t, pink=False):
    for i in range(9):
        a = i*tau/9+t*.55
        u, v = x+14*cos(a)*s, y+14*sin(a)*s
        circle(u, v, 7*s, '#ff73a4' if pink else WH, '#953c6e' if s > 1 else None, 2)
        if s > 1:
            circle(u-1, v-3, 3*s, WH if not pink else '#ffbbbc')
    circle(x, y, s*11, '#ffac26', '#84363a' if s > 1 else None, 2)
    circle(x, y-2*s, 8*s, GOLD)
    if s > 1:
        for i in [-1, 1]:
            oval(x+i*4*s, y-2*s, 1.5, 3, INK)
        line([(x-3*s, y+2*s), (x, y+4*s), (x+3*s, y+2*s)], INK, 2)


def bee(x, y, t, happy=False):
    wing = sin(t*32)*10+16
    for a in [1, -1]:
        oval(x+8+11*a, y-14-wing*.5, 12, wing*.69, '#a4f6ff', INK, 2)
        oval(x+7+11*a, y-15-wing*.55, 7, wing*.4, WH)
    for j in [-8, 9]:
        line([(x+j, y+11), (x+j+4, y+21)], INK, 3)
        circle(x+j+4, y+21, 3, INK)
    poly([(x+24, y-3), (x+38, y+4), (x+23, y+8)], INK)
    oval(x, y, 29, 18, GOLD, INK, 3)
    for j in [7, 20]:
        line([(x+j-5, y-15), (x+j, y-7), (x+j, y+9), (x+j-4, y+14)], '#51223f', 6)
    oval(x-16, y, 21, 20, '#ffb733', INK, 3)
    oval(x-17, y-3, 18, 15, '#ffdf5e')
    for j in [-1, 1]:
        u = x-19+j*8
        line([(u, y-16), (u+j*4, y-28)], INK, 2)
        circle(u+j*4, y-28, 3, INK)
        oval(x-18+j*13, y+6, 4, 2, '#fa6e58')
        if happy:
            line([(u-3, y), (u, y-3), (u+3, y)], INK, 2)
        else:
            oval(u, y-1, 3, 5, INK)
            circle(u-1, y-3, 1, WH)
    line([(x-22, y+6), (x-19, y+8), (x-16, y+6)], INK, 2)


def berry(x, y):
    line([(x, y-5), (x+5, y-16), (x+11, y-17)], '#375827', 3)
    oval(x+13, y-15, 7, 3, '#6cc544', '#284535', 2)
    circle(x, y, 11, '#de2755', INK, 2)
    oval(x-2, y-3, 7, 5, '#ff6479')
    circle(x-4, y-5, 2, WH)


def cupcake(x, y, t, panic):
    poly([(x-36, y-3), (x+36, y-3), (x+26, y+39), (x-26, y+39)], '#774bb1', INK, 3)
    for i in range(-4, 5):
        line([(x+i*7, y+1), (x+i*5, y+35)], '#b56fca', 4)
    for j in [-1, 1]:
        u = x+31*j
        line([(u, y+20), (u+9*j, y+21), (u+j*15, y+19-panic*18+3*sin(7*t+j))], INK, 3)
        circle(u+j*15, y+19-panic*18+3*sin(7*t+j), 4, WH, INK)
    oval(x, y-1, 37, 12, '#af542c', INK, 2)
    for k in range(3):
        u = x+4*sin(3*k+t*4)
        v = y-9-12*k
        r = 39-8*k
        oval(u, v, r, 15, '#f17599', INK, 2)
        oval(u, v-4, r-2, 9, '#ffb5b6')
        oval(u-2, v-7, r-6, 6, '#ffe1d2')
        for j in range(6):
            a = u-r*.75+.28*r*j
            b = v-4-2*sin(j*32+k*3)
            line([(a-2, b+sin(j)*2), (a+2, b-sin(j)*2)], [PINK, ICY, GOLD][j%3], 2)
    for i in [-1, 1]:
        u = x+i*11
        oval(u, y+18, 4, 6, INK)
        circle(u+1, y+16, 2, WH)
        oval(x+i*19, y+24, 4, 2, '#ef70a4')
        if panic > .5:
            line([(u-3, y+10-2*i), (u+4, y+10+2*i)], INK, 2)
    if panic > .5:
        oval(x, y+26, 5, 6, INK)
    else:
        line([(x-5, y+24), (x, y+28), (x+5, y+24)], INK, 2)


def picnic(t):
    """Panic at the Picnic. One cupcake gets a surprise from a visiting pollinator."""
    gradient((0, '#37bdde'), (86, '#8af0e8'), (125, '#f8f9a9'))
    circle(318, 41, 25, '#fff49d')
    circle(318, 41, 22, '#ffe55f')
    for i in range(12):
        a = i*tau/12+t*.13
        line([(318+30*cos(a), 41+30*sin(a)), (318+36*cos(a), 41+36*sin(a))], WH, 3)
    for i in range(3):
        cloud(164*i+42-5*t, 40+16*sin(i*6))
    for j in range(2):
        points = [(x, 106+j*22+16*sin(x*.025+3*j)) for x in range(-5, 400, 5)]
        poly(points+[(400, 160), (-5, 160)], ['#72c88d', '#79dc75'][j])
        line(points, ['#caff95', '#b5f176'][j], 4)
    for i in range(26):
        x = i*17
        y = 135+7*sin(i*43)
        line([(x, y+8), (x, y-8)], '#3da36d', 2)
        bloom(x+sin(t*3+i), y-5, .29, t, i%3 == 0)
    for j in range(7):
        for i in range(15):
            x = 27*i
            y = 142+j*14
            box(x, y, x+27, y+14, ['#ffefe1', '#ffb6aa', '#ee6b78'][i%2+j%2])
    # A lemonade with ice and a striped straw at the edge of the blanket.
    oval(24, 176, 30, 6, '#b25b75')
    poly([(-2, 109), (50, 109), (43, 176), (5, 176)], '#adf5e8', INK, 2)
    poly([(3, 120), (46, 120), (40, 171), (9, 171)], GOLD)
    for i in [-1, 1]:
        box(17+i*9, 122, 28+i*9, 134, '#fff0bf', WH)
    line([(36, 158), (27, 90), (10, 82)], PINK, 5)
    for i in range(7):
        line([(27+i, 92+9*i), (29+i, 98+9*i)], WH, 4)
    circle(47, 109, 13, '#ffb639', WH, 2)
    for i in range(7):
        a = i*tau/7
        line([(47, 109), (47+11*cos(a), 109+11*sin(a))], WH)
    oval(341, 178, 47, 9, '#944d74')
    for i in range(3):
        v = 169-i*11
        oval(341, v, 35, 11, '#d86734', INK, 2)
        oval(341, v-5, 35, 10, '#f6bd65', INK, 2)
        for j in range(5):
            oval(319+j*11, v-5+4*sin(i+j*37), 3, 2, '#722c42')
    oval(159, 186, 84, 14, '#bb647a')
    oval(159, 179, 83, 14, '#91d3ea', INK, 2)
    oval(159, 176, 83, 14, WH, INK, 2)
    oval(159, 177, 69, 8, '#c1edf0')
    panic = ease(2.2, 3, t)-ease(6.3, 6.7, t)
    y = 136+5*panic+1.7*sin(4*t)
    x = 159+4*panic*sin(t*24)
    bx = 449-202*ease(0, 2.6, t)-84*ease(3.4, 5.2, t)+124*ease(5.2, 7.6, t)-17*ease(8.2, 9.1, t)
    by = 73+15*sin(t*3)-14*ease(3.7, 4.6, t)+14*ease(5.7, 7.2, t)
    bloom_size = ease(6.2, 7.25, t)
    cupcake(x, y, t, panic)
    if not bloom_size:
        berry(x, y-52)
    else:
        line([(x, y-43), (x, y-75)], '#22785b', 5)
        bloom(x, y-72, bloom_size*1.8, t, True)
    if 2.3 < t < 3.85:
        for j in range(3):
            line([(x-41, y-43+j*8), (x-55, y-53+j*18)], INK, 3)
    if 4.5 < t < 7.8:
        rng = Random(7332)
        for i in range(32):
            q = clip((t-4.5-rng.random()*.9)/1.8)
            spark(163+42*q*cos(i*91), 44+72*q+12*sin(6*q+i), 6*sin(pi*q), [GOLD, WH, PINK][i%3])
    bee(bx, by, t, t > 7.4)
    if t > 8:
        for i in range(5):
            f = ((t-8)*.56-i*.2)%1
            heart(226+16*sin(i*5+t*2), 100-86*f, 1.15*sin(pi*f))


def render(index, story, poster, qp):
    global D, frame
    out = OUT/f'{index}.mp4'
    args = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-vcodec', 'rawvideo', '-pix_fmt', 'rgb24',
          '-s', f'{W}x{H}', '-framerate', str(FPS), '-i', 'pipe:0', '-an',
          '-vf', 'scale=iw*2:ih*2:flags=neighbor', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'slow',
          '-crf', str(qp), '-threads', '3', '-movflags', '+faststart', str(out)]
    with Popen(args, stdin=PIPE) as proc:
        for i in range(12*FPS):
            frame = Image.new("RGB", (W, H))
            D = ImageDraw.Draw(frame)
            story(i/FPS)
            if i == round(FPS*poster):
                frame.resize((W*2, H*2), Image.Resampling.NEAREST).save(out.with_suffix('.webp'), lossless=True)
            proc.stdin.write(frame.tobytes())
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("ffmpeg failed")
    print(index, out.stat().st_size, flush=True)

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    render(1, gravity, 3.45, 21)
    render(2, overdrive, 4.25, 29)
    render(3, picnic, 3.15, 22)
