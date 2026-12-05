"""
Real texture scans for the realistic textures (spec 008): CC0 photo scans from ambientCG and
Poly Haven, turned into seamless 128 px greyscale tiles and written to src/engine/scans.ts.
Run from the repo root: python3 tools/build-scans.py [cache dir]   (needs Pillow + numpy, network)
Each scan uses its height map ('disp'), or the colour photo as grey ('color'), or the fence
opacity ('opacity'). ZOOM crops in (cross-faded at the edges so the crop still tiles) where a
whole 1K map would shrink to noise at 128 px.
"""
import io, json, os, subprocess, sys, zipfile
import numpy as np
from PIL import Image, ImageOps

M = {  # our id: (source, asset, map)
 'paper':('ac','Paper001','disp'),'watercolour':('ac','Paper006','disp'),'coldpress':('ac','Paper005','disp'),'laid':('ac','Paper004','disp'),
 'wrinkled':('ac','Paper003','disp'),'handmade':('ac','Paper002','disp'),'cardboard':('ac','Cardboard004','disp'),
 'canvas':('ac','Fabric061','disp'),'burlap':('ph','hessian_230','disp'),'fibre':('ac','Fabric087','disp'),'linen':('ph','rough_linen','disp'),
 'denim':('ac','Fabric077','disp'),'felt':('ac','Fabric034','disp'),'knit':('ph','knitted_fleece','disp'),'mesh':('ac','Fence003','opacity'),'rope':('ac','Rope002','disp'),
 'bark':('ac','Bark001','disp'),'wood':('ac','Wood092','color'),'sand':('ac','Ground054','disp'),'cracked':('ph','brown_mud_dry','disp'),
 'sponge':('ac','Sponge001','disp'),'leaf':('ac','Leaf001','color'),'grass':('ac','Grass004','disp'),'fur':('ph','curly_teddy_natural','disp'),
 'cork':('ac','Cork002','disp'),'coral':('ph','coral_fort_wall_01','color'),'leaves':('ac','ScatteredLeaves008','color'),'treerings':('ac','TreeEnd004','color'),
 'stone':('ac','Rock030','color'),'concrete':('ac','Concrete034','color'),'marble':('ac','Marble012','color'),'granite':('ac','Granite002A','color'),
 'rust':('ac','Rust009','disp'),'terrazzo':('ac','Terrazzo013','color'),'plaster':('ac','Plaster001','disp'),'gravel':('ac','Gravel023','disp'),
 'brick':('ac','Bricks105','disp'),'tiles':('ac','Tiles107','disp'),'planks':('ac','Planks023A','disp'),'diamondplate':('ac','DiamondPlate001','disp'),
 'chainlink':('ac','Fence007A','opacity'),'asphalt':('ac','Asphalt031','disp'),'tyre':('ph','muddy_tracks','disp'),'peeling':('ph','peeling_painted_wall','disp'),
 'skin':('ac','Leather030','disp'),'snakeskin':('ac','Leather008','disp'),'lichen':('ph','lichen_rock','color'),
}

ZOOM = {'burlap': .25, 'knit': .25, 'denim': .5, 'leaves': .5, 'canvas': .5, 'fibre': .5, 'felt': .5, 'linen': .5, 'grass': .5, 'sand': .5, 'cork': .5,
        'gravel': .5, 'granite': .5, 'brick': .5, 'asphalt': .5, 'watercolour': .5, 'coldpress': .5, 'paper': .5}
EQUALIZE = {'treerings'}
N = 128
UA = ['-A', 'texture-fetch/1.0']
ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'


def fetch(k, cache):
    src, aid, mp = M[k]
    dst = os.path.join(cache, f'{k}.png')
    if os.path.exists(dst):
        return Image.open(dst)
    if src == 'ac':
        z = os.path.join(cache, f'{aid}.zip')
        subprocess.run(['curl', '-sL', *UA, '--max-time', '300', '-o', z, f'https://ambientcg.com/get?file={aid}_1K-JPG.zip'], check=True)
        zf = zipfile.ZipFile(z)
        key = {'disp': 'Displacement', 'color': 'Color', 'opacity': 'Opacity'}[mp]
        names = [n for n in zf.namelist() if key in n and n.lower().endswith(('.jpg', '.png'))] or [n for n in zf.namelist() if 'Color' in n]
        img = Image.open(io.BytesIO(zf.read(names[0])))
        os.remove(z)
    else:
        files = json.loads(subprocess.run(['curl', '-s', *UA, f'https://api.polyhaven.com/files/{aid}'], capture_output=True, check=True).stdout)
        key = {'disp': 'Displacement', 'color': 'Diffuse', 'opacity': 'Opacity'}[mp]
        key = key if key in files else 'Diffuse'
        url = files[key]['1k']['jpg']['url']
        img = Image.open(io.BytesIO(subprocess.run(['curl', '-sL', *UA, '--max-time', '120', url], capture_output=True, check=True).stdout))
    img = img.convert('L')
    img.save(dst)
    return img


def square(im):
    w, h = im.size
    if abs(w / h - 2) < 0.05:
        c = Image.new('L', (w, w)); c.paste(im, (0, 0)); c.paste(im, (0, h)); im = c
    elif abs(h / w - 2) < 0.05:
        c = Image.new('L', (h, h)); c.paste(im, (0, 0)); c.paste(im, (w, 0)); im = c
    return np.asarray(im.resize((1024, 1024), Image.LANCZOS), dtype=np.float64)


def crop_seamless(a, f):
    """A seamless tile from a zoomed-in crop: the margin past the crop is cross-faded over its start."""
    c = int(1024 * f); m = int(c * 0.2)
    r = a[:c + m, :c + m]
    def fold(r, axis):
        r = np.moveaxis(r, axis, 0)
        o = r[:c].copy(); t = (np.arange(m) / m)[:, None]
        o[:m] = r[c:c + m] * (1 - t) + r[:m] * t
        return np.moveaxis(o, 0, axis)
    return fold(fold(r, 0), 1)


def tile(k, cache):
    a = square(fetch(k, cache))
    if ZOOM.get(k, 1) < 1:
        a = crop_seamless(a, ZOOM[k])
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((N, N), Image.LANCZOS)
    return ImageOps.equalize(im) if k in EQUALIZE else ImageOps.autocontrast(im, cutoff=1)


def main():
    cache = sys.argv[1] if len(sys.argv) > 1 else '.scan-cache'
    os.makedirs(cache, exist_ok=True)
    lines = []
    for k in M:
        px = np.asarray(tile(k, cache), dtype=np.int32) >> 2  # 6 bits: one base64 character per pixel
        src, aid, _ = M[k]
        name = 'ambientCG' if src == 'ac' else 'Poly Haven'
        data = ''.join(ALPHA[v] for v in px.flatten())
        lines.append(f"  // {name} {aid} (CC0)\n  {k}: '{data}',")
        print('ok', k, flush=True)
    head = ('/**\n'
            ' * Real texture scans (spec 008), generated by tools/build-scans.py: CC0 photo scans from\n'
            ' * ambientCG and Poly Haven as seamless 128 x 128 greyscale tiles, 6 bits per pixel, one base64\n'
            ' * character each (A = 0 ... / = 63), row by row. Do not edit by hand.\n'
            ' */\n')
    with open('src/engine/scans.ts', 'w') as f:
        f.write(head + f'export const SCAN_RES = {N}\n\nexport const SCANS: Record<string, string> = {{\n' + '\n'.join(lines) + '\n}\n')


if __name__ == '__main__':
    main()
