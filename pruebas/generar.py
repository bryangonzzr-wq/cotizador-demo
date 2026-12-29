"""Crea fotos simuladas de las listas ficticias. Uso: node papeles_png.js SALIDA && python3 generar.py SALIDA
Son simulaciones: sirven para comparar versiones del lector, no reemplazan fotos reales de teléfono."""
import sys, os, glob, zlib
import numpy as np
from PIL import Image, ImageFilter
out = sys.argv[1]
W, H = 2250, 3000  # foto vertical de teléfono, ya en el tamaño máximo que usa la página

def coeffs(dst, src):
    A, b = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u*x, -u*y], [0, 0, 0, x, y, 1, -v*x, -v*y]]; b += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(b, float))

def place(paper, r, tilt, persp, zoom=1):
    """Hoja sobre una mesa, con giro (grados) y perspectiva (fracción)."""
    bg = np.array(r.choice([[88, 70, 52], [120, 118, 112], [60, 62, 68]]), float)
    noise = Image.fromarray(r.normal(128, 40, (H//25, W//25)).clip(0, 255).astype('uint8')).resize((W, H), Image.BICUBIC)
    desk = bg[None, None] * (0.8 + 0.4*np.asarray(noise, float)[..., None]/255)
    m = r.uniform(.05, .08); w = W*(1-2*m); h = w*paper.height/paper.width
    if h > H*(1-2*m): h = H*(1-2*m); w = h*paper.width/paper.height
    q = np.array([[-w/2, -h/2], [w/2, -h/2], [w/2, h/2], [-w/2, h/2]])
    p = persp*w/2
    q += np.array([[p, 0], [-p, p*.6], [0, 0], [0, 0]]) if r.random() < .5 else np.array([[0, 0], [-p*.4, p], [-p*.4, -p], [0, 0]])
    a = np.deg2rad(tilt); q = q @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
    s = min(1, .97*W/np.ptp(q[:, 0]), .97*H/np.ptp(q[:, 1])); q = q*s*zoom + [W/2, H/2 + H*(zoom-1)*.45]
    c = coeffs(q, [(0, 0), (paper.width, 0), (paper.width, paper.height), (0, paper.height)])
    im = np.asarray(paper.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC), float)
    k = np.asarray(Image.new('L', paper.size, 255).transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC), float)[..., None]/255
    return im*k + desk*(1-k), q

def grid(): return np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))

def photo(paper, cond, r):
    tilt, persp = r.uniform(-1, 1), r.uniform(0, .02); blur = .8; sigma = 3; q = 90
    if cond == 'inclinada': tilt, persp = r.choice([-1, 1])*r.uniform(4, 9), r.uniform(.05, .10)
    zoom = 1
    if cond == 'cerca': tilt, persp, zoom = r.uniform(-4, 4), r.uniform(.02, .05), 1.13  # los bordes de la hoja quedan fuera
    im, quad = place(paper, r, tilt, persp, zoom); x, y = grid()
    light = 1 - .15*np.clip(x*r.uniform(-1, 1) + y*r.uniform(-1, 1), -1, 1)
    if cond == 'sombra':  # sombra de la mano o del teléfono, borde suave
        a = r.uniform(0, np.pi); d = (x-.5)*np.cos(a) + (y-.5)*np.sin(a) + .06*np.sin(6*(y-x)+r.uniform(0, 6))
        light *= 1 - r.uniform(.5, .65)/(1+np.exp(-(d-r.uniform(-.1, .1))*r.uniform(25, 70)))
    if cond == 'pocaluz': light *= r.uniform(.22, .32); blur = 1.7; sigma = 9; q = 80
    im = im*light[..., None]
    if cond == 'reflejo':  # brillo de lámpara o flash sobre parte de la tabla
        cx, cy = r.uniform(.45, .8), r.uniform(.3, .5); sx, sy = r.uniform(.10, .17), r.uniform(.05, .09)
        g = np.exp(-(((x-cx)/sx)**2 + ((y-cy)/sy)**2)/1.4)[..., None]; im = im + (262-im)*np.clip(g*r.uniform(1., 1.25), 0, 1)
    im = np.asarray(Image.fromarray(im.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(blur)), float)
    im += r.normal(0, sigma, im.shape) + r.normal(0, sigma*.6, (H, W, 1))
    if cond == 'pocaluz': im = im*np.array([1.06, 1, .84])
    return Image.fromarray(im.clip(0, 255).astype('uint8')), q

for f in sorted(glob.glob(os.path.join(out, 'papel', '*.png'))):
    pid = os.path.basename(f)[:-4]; paper = Image.open(f).convert('RGB')
    for cond in ['limpia', 'inclinada', 'sombra', 'reflejo', 'pocaluz', 'cerca']:
        if os.path.exists(os.path.join(out, f'{pid}_{cond}.jpg')): continue
        r = np.random.default_rng(zlib.crc32((pid+cond).encode()))
        im, q = photo(paper, cond, r); im.save(os.path.join(out, f'{pid}_{cond}.jpg'), quality=q)
