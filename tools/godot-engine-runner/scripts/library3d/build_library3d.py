#!/usr/bin/env python3
"""Build SINA's vetted CC0 3D asset library (tools/godot-engine-runner/assets/library3d/).

Provenance script, run by a maintainer, never by the game builder. It reads the
original CC0 downloads (paths below, archives pinned by SHA-256), converts each
picked file to a web-friendly form and writes:

  assets/library3d/<kind>/<file>         the shipped files
  assets/library3d/manifest.json          id, kind, licence, author, source page, archive SHA-256, file SHA-256
  backend/src/engine/catalog/library3d.generated.ts   the same catalog for TypeScript (ids are an enum)

Only CC0-1.0 sources are accepted (Kenney, Poly Haven, ambientCG). Each source's
licence page was read on 2026-12-19 and its licence text is copied into
assets/library3d/LICENSES/. Usage:

  python3 build_library3d.py --src <download dir> --repo <repo root>

<download dir> must hold: kenney/<pack>.zip (extracted next to it), polyhaven/<name>.jpg
(tonemapped JPGs), ambientcg/<Id>_1K-JPG.zip (extracted to <Id>/). Needs Pillow.
"""
import argparse, hashlib, io, json, os, shutil, struct, sys
from PIL import Image

CC0 = 'CC0-1.0'
CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/'

# Original archives (SHA-256 of the downloaded zip / jpg, checked before use).
SOURCES = {
    'kenney-platformer-kit': {'page': 'https://kenney.nl/assets/platformer-kit', 'author': 'Kenney (www.kenney.nl)', 'archive': 'kenney/platformer-kit.zip',
                              'sha256': '899605d237367688c6b42e41fff2206c0fb8d626163158294556353f7baa7c1b', 'license_file': 'kenney/platformer-kit/License.txt', 'version': '4.1'},
    'kenney-nature-kit': {'page': 'https://kenney.nl/assets/nature-kit', 'author': 'Kenney (www.kenney.nl)', 'archive': 'kenney/nature-kit.zip',
                          'sha256': 'fa7974a0d342bfe63c38664ba9f8ec1a4aab8ea25f099bdc56870e33588c4d9d', 'license_file': 'kenney/nature-kit/License.txt'},
    'kenney-interface-sounds': {'page': 'https://kenney.nl/assets/interface-sounds', 'author': 'Kenney (www.kenney.nl)', 'archive': 'kenney/interface-sounds.zip',
                                'sha256': 'f2193d072726d6758a5f7871b2dcc54dcce0d5c35c6f0a62f92549b327c81232', 'license_file': 'kenney/interface-sounds/License.txt'},
    'kenney-impact-sounds': {'page': 'https://kenney.nl/assets/impact-sounds', 'author': 'Kenney (www.kenney.nl)', 'archive': 'kenney/impact-sounds.zip',
                             'sha256': '029d734af1582474edf3a694d1b0cebc97c1c152f2f39fa34d4c2bafc5de77f8', 'license_file': 'kenney/impact-sounds/License.txt'},
    'kenney-digital-audio': {'page': 'https://kenney.nl/assets/digital-audio', 'author': 'Kenney (www.kenney.nl)', 'archive': 'kenney/digital-audio.zip',
                             'sha256': '24e6ce28b76a6d8c89cff4d331e0965ff5c3de8a73c612028e9d363cc64e4f06', 'license_file': 'kenney/digital-audio/License.txt'},
    'kenney-music-jingles': {'page': 'https://kenney.nl/assets/music-jingles', 'author': 'Kenney (www.kenney.nl)', 'archive': 'kenney/music-jingles.zip',
                             'sha256': 'b729ba57959bd58793d2c5cafa348aaf2655d354f3da35ec4729e03ec77197b8', 'license_file': 'kenney/music-jingles/License.txt'},
    'polyhaven': {'page': 'https://polyhaven.com/license', 'author': 'Poly Haven', 'license_file': None},
    'ambientcg': {'page': 'https://docs.ambientcg.com/license/', 'author': 'ambientCG (Lennart Demes)', 'license_file': None},
}

PK = 'kenney/platformer-kit/Models/GLB format/'
NK = 'kenney/nature-kit/Models/GLTF format/'
ANIM = {'idle': 'idle', 'run': 'sprint', 'walk': 'walk', 'jump': 'jump', 'fall': 'fall', 'die': 'die'}

# id, kind, title, source key, source path, extra meta. Kinds: character, pickup, obstacle, prop, block, sky, texture, sfx.
MODELS = [
    ('char_oobi', 'character', 'Character Oobi (animated)', 'kenney-platformer-kit', PK + 'character-oobi.glb', {'anims': ANIM}),
    ('char_oodi', 'character', 'Character Oodi (animated)', 'kenney-platformer-kit', PK + 'character-oodi.glb', {'anims': ANIM}),
    ('char_ooli', 'character', 'Character Ooli (animated)', 'kenney-platformer-kit', PK + 'character-ooli.glb', {'anims': ANIM}),
    ('char_oopi', 'character', 'Character Oopi (animated)', 'kenney-platformer-kit', PK + 'character-oopi.glb', {'anims': ANIM}),
    ('char_oozi', 'character', 'Character Oozi (animated)', 'kenney-platformer-kit', PK + 'character-oozi.glb', {'anims': ANIM}),
    ('coin_gold', 'pickup', 'Gold coin', 'kenney-platformer-kit', PK + 'coin-gold.glb', {}),
    ('star', 'pickup', 'Star', 'kenney-platformer-kit', PK + 'star.glb', {}),
    ('jewel', 'pickup', 'Jewel', 'kenney-platformer-kit', PK + 'jewel.glb', {}),
    ('heart', 'pickup', 'Heart', 'kenney-platformer-kit', PK + 'heart.glb', {}),
    ('crate', 'obstacle', 'Wooden crate', 'kenney-platformer-kit', PK + 'crate.glb', {}),
    ('crate_strong', 'obstacle', 'Reinforced crate', 'kenney-platformer-kit', PK + 'crate-strong.glb', {}),
    ('barrel', 'obstacle', 'Barrel', 'kenney-platformer-kit', PK + 'barrel.glb', {}),
    ('spike_block', 'obstacle', 'Spike block', 'kenney-platformer-kit', PK + 'spike-block.glb', {}),
    ('spike_block_wide', 'obstacle', 'Wide spike block', 'kenney-platformer-kit', PK + 'spike-block-wide.glb', {}),
    ('trap_spikes', 'obstacle', 'Floor spikes', 'kenney-platformer-kit', PK + 'trap-spikes.glb', {}),
    ('rock_large', 'obstacle', 'Large rock', 'kenney-nature-kit', NK + 'rock_largeA.glb', {}),
    ('statue_block', 'obstacle', 'Stone block', 'kenney-nature-kit', NK + 'statue_block.glb', {}),
    ('log_large', 'obstacle', 'Large log', 'kenney-nature-kit', NK + 'log_large.glb', {}),
    ('fence_planks', 'obstacle', 'Plank fence', 'kenney-nature-kit', NK + 'fence_planks.glb', {}),
    ('tree', 'prop', 'Round tree', 'kenney-platformer-kit', PK + 'tree.glb', {}),
    ('tree_pine', 'prop', 'Pine tree', 'kenney-platformer-kit', PK + 'tree-pine.glb', {}),
    ('tree_snow', 'prop', 'Snowy tree', 'kenney-platformer-kit', PK + 'tree-pine-snow.glb', {}),
    ('tree_detailed', 'prop', 'Detailed tree', 'kenney-nature-kit', NK + 'tree_detailed.glb', {}),
    ('tree_fall', 'prop', 'Autumn tree', 'kenney-nature-kit', NK + 'tree_default_fall.glb', {}),
    ('tree_palm', 'prop', 'Palm tree', 'kenney-nature-kit', NK + 'tree_palmTall.glb', {}),
    ('cactus', 'prop', 'Cactus', 'kenney-nature-kit', NK + 'cactus_tall.glb', {}),
    ('rock_tall', 'prop', 'Tall rock', 'kenney-nature-kit', NK + 'rock_tallA.glb', {}),
    ('bush', 'prop', 'Large bush', 'kenney-nature-kit', NK + 'plant_bushLarge.glb', {}),
    ('mushrooms', 'prop', 'Mushrooms', 'kenney-platformer-kit', PK + 'mushrooms.glb', {}),
    ('flowers', 'prop', 'Flowers', 'kenney-platformer-kit', PK + 'flowers.glb', {}),
    ('grass', 'prop', 'Grass tuft', 'kenney-platformer-kit', PK + 'grass.glb', {}),
    ('statue_obelisk', 'prop', 'Obelisk', 'kenney-nature-kit', NK + 'statue_obelisk.glb', {}),
    ('campfire', 'prop', 'Campfire', 'kenney-nature-kit', NK + 'campfire_stones.glb', {}),
    ('flag', 'prop', 'Flag', 'kenney-platformer-kit', PK + 'flag.glb', {}),
    ('chest', 'prop', 'Chest', 'kenney-platformer-kit', PK + 'chest.glb', {}),
    ('block_grass', 'block', 'Grass block', 'kenney-platformer-kit', PK + 'block-grass-large.glb', {}),
    ('block_snow', 'block', 'Snow block', 'kenney-platformer-kit', PK + 'block-snow-large.glb', {}),
    ('platform', 'block', 'Platform', 'kenney-platformer-kit', PK + 'platform.glb', {}),
]

SKIES = [
    ('sky_day', 'Kloofendal 48d Partly Cloudy (Pure Sky)', 'kloofendal_48d_partly_cloudy_puresky', 'Greg Zaal, Jarod Guest', '3f2b19fa9c14943b34e5d4f480ba13ba'),
    ('sky_dusk', 'Qwantani Dusk 2 (Pure Sky)', 'qwantani_dusk_2_puresky', 'Greg Zaal, Jarod Guest', '8b705f037f06374abc9b0c6bdaf842e5'),
    ('sky_night', 'Satara Night (No Lamps)', 'satara_night_no_lamps', 'Greg Zaal', 'f2179766b4bf4b9861bd547757cff9a2'),
]

TEXTURES = [
    ('tex_grass', 'Grass 004', 'Grass004', '4b63495f459db8481f4d5144e4e9069345c81cf898cc71f2216f5dd3bb344469'),
    ('tex_ground', 'Ground 037', 'Ground037', '4e69db2b7251b1736fa70fe6fe4ab80d64bd220117dd5dd4c7caaead51c2574e'),
    ('tex_paving', 'Paving Stones 070', 'PavingStones070', '84be05ad935c2a8ea0dd3b82dd18c9e1faf7eeae222b85d96beb14ed16276132'),
    ('tex_asphalt', 'Asphalt 026 B', 'Asphalt026B', '037374d90418d37c12ec5c757487d481a28afe02abd778442a1d8f611ca4df16'),
    ('tex_planks', 'Planks 021', 'Planks021', '9a593ffe4194132bd8c881558b47107f2c3c739018bbdad12fca5d877c90746a'),
    ('tex_metal', 'Metal Plates 006', 'MetalPlates006', '0b7d3736bf76103f158bc2f550e28b54a2ea9ba553c9253ac172eca3bafb02b5'),
    ('tex_rock', 'Rock 030', 'Rock030', '2fd0bc2d214e2487c19062ed0798a85dd135b41cfc12bbaed42d5acae238f989'),
]

SFX = [
    ('sfx_pickup', 'Coin pickup (confirmation_001)', 'kenney-interface-sounds', 'kenney/interface-sounds/Audio/confirmation_001.ogg'),
    ('sfx_powerup', 'Power-up (powerUp3)', 'kenney-digital-audio', 'kenney/digital-audio/Audio/powerUp3.ogg'),
    ('sfx_jump', 'Jump (phaseJump1)', 'kenney-digital-audio', 'kenney/digital-audio/Audio/phaseJump1.ogg'),
    ('sfx_hit', 'Hit (impactPunch_heavy_000)', 'kenney-impact-sounds', 'kenney/impact-sounds/Audio/impactPunch_heavy_000.ogg'),
    ('sfx_land', 'Land (impactSoft_medium_000)', 'kenney-impact-sounds', 'kenney/impact-sounds/Audio/impactSoft_medium_000.ogg'),
    ('sfx_click', 'UI click (click_001)', 'kenney-interface-sounds', 'kenney/interface-sounds/Audio/click_001.ogg'),
    ('sfx_win', 'Win jingle (jingles_NES00)', 'kenney-music-jingles', 'kenney/music-jingles/Audio/8-Bit jingles/jingles_NES00.ogg'),
    ('sfx_lose', 'Lose jingle (jingles_NES09)', 'kenney-music-jingles', 'kenney/music-jingles/Audio/8-Bit jingles/jingles_NES09.ogg'),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def embed_glb(path: str) -> bytes:
    """Return a self-contained .glb: external image files (Kenney's Textures/colormap.png) become buffer views."""
    raw = open(path, 'rb').read()
    magic, version, _length = struct.unpack('<III', raw[:12])
    assert magic == 0x46546C67 and version == 2, path
    jlen, jtype = struct.unpack('<II', raw[12:20])
    doc = json.loads(raw[20:20 + jlen])
    off = 20 + jlen
    binary = b''
    if off < len(raw):
        blen, btype = struct.unpack('<II', raw[off:off + 8])
        binary = raw[off + 8: off + 8 + blen]
    binary = bytearray(binary)
    for image in doc.get('images', []):
        uri = image.get('uri')
        if not uri:
            continue
        assert not uri.startswith('data:') and '..' not in uri, uri
        data = open(os.path.join(os.path.dirname(path), uri), 'rb').read()
        while len(binary) % 4:
            binary.append(0)
        doc.setdefault('bufferViews', []).append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data)})
        binary.extend(data)
        image.pop('uri')
        image['bufferView'] = len(doc['bufferViews']) - 1
        image['mimeType'] = 'image/png' if uri.lower().endswith('.png') else 'image/jpeg'
    while len(binary) % 4:
        binary.append(0)
    if not doc.get('buffers'):
        doc['buffers'] = [{}]
    doc['buffers'][0] = {'byteLength': len(binary)}
    js = json.dumps(doc, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binary), 0x004E4942) + bytes(binary)
    return out


def glb_animations(data: bytes) -> list:
    jlen = struct.unpack('<I', data[12:16])[0]
    return [a.get('name') for a in json.loads(data[20:20 + jlen]).get('animations', [])]


def jpeg(img: Image.Image, size, quality=84) -> bytes:
    img = img.convert('RGB').resize(size, Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=quality, optimize=True, progressive=False)
    return buf.getvalue()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True)
    ap.add_argument('--repo', required=True)
    args = ap.parse_args()
    src = lambda p: os.path.join(args.src, p)
    out_root = os.path.join(args.repo, 'tools/godot-engine-runner/assets/library3d')
    if os.path.isdir(out_root):
        shutil.rmtree(out_root)
    for sub in ('models', 'sky', 'textures', 'audio', 'LICENSES'):
        os.makedirs(os.path.join(out_root, sub))

    for key, s in SOURCES.items():
        if s.get('archive'):
            got = sha256(open(src(s['archive']), 'rb').read())
            if got != s['sha256']:
                sys.exit(f'{key}: archive SHA-256 mismatch ({got})')
        if s.get('license_file'):
            text = open(src(s['license_file']), encoding='utf-8', errors='replace').read()
            if 'Creative Commons Zero, CC0' not in text:
                sys.exit(f'{key}: licence file does not say CC0')
            open(os.path.join(out_root, 'LICENSES', f'{key}.txt'), 'w').write(text)
    open(os.path.join(out_root, 'LICENSES', 'polyhaven.txt'), 'w').write(
        'Poly Haven HDRIs (https://polyhaven.com). Licence page https://polyhaven.com/license (read 2026-12-19):\n'
        '"Our assets are all licensed as CC0, which is effectively Public Domain ... You can use our assets for any purpose,\n'
        'including commercial work. You do not need to give credit ... You can redistribute them".\n'
        f'Licence: Creative Commons CC0 1.0 Universal, {CC0_URL}\n')
    open(os.path.join(out_root, 'LICENSES', 'ambientcg.txt'), 'w').write(
        'ambientCG materials (https://ambientcg.com). Licence page https://docs.ambientcg.com/license/ (read 2026-12-19):\n'
        '"All ambientCG assets are provided under the Creative Commons CC0 1.0 Universal License ... You can include the raw files\n'
        'in your project, for example a video game."\n'
        f'Licence: Creative Commons CC0 1.0 Universal, {CC0_URL}\n')

    assets = []

    def add(entry, files):
        recs = []
        for rel, data in files:
            with open(os.path.join(out_root, rel), 'wb') as fh:
                fh.write(data)
            recs.append({'path': rel, 'sha256': sha256(data), 'bytes': len(data)})
        entry['files'] = recs
        entry['license'] = CC0
        entry['licenseUrl'] = CC0_URL
        assets.append(entry)

    for aid, kind, title, skey, spath, meta in MODELS:
        data = embed_glb(src(spath))
        s = SOURCES[skey]
        entry = {'id': aid, 'kind': kind, 'title': title, 'author': s['author'], 'source': s['page'], 'sourceArchiveSha256': s['sha256'],
                 'sourceFile': spath.split('/', 1)[1], 'licenseFile': f'LICENSES/{skey}.txt',
                 'modified': 'external colormap texture embedded into the .glb (no content change)' if b'colormap' in open(src(spath), 'rb').read() else 'none'}
        if meta.get('anims'):
            names = glb_animations(data)
            for role, name in meta['anims'].items():
                if name not in names:
                    sys.exit(f'{aid}: animation {name} missing')
            entry['anims'] = meta['anims']
        add(entry, [(f'models/{aid}.glb', data)])

    for aid, title, name, author, md5 in SKIES:
        raw = open(src(f'polyhaven/{name}.jpg'), 'rb').read()
        if hashlib.md5(raw).hexdigest() != md5:
            sys.exit(f'{aid}: md5 mismatch vs Poly Haven API')
        img = Image.open(io.BytesIO(raw))
        add({'id': aid, 'kind': 'sky', 'title': title, 'author': f'{author} / Poly Haven', 'source': f'https://polyhaven.com/a/{name}',
             'sourceFile': f'HDRIs/extra/Tonemapped JPG/{name}.jpg', 'sourceMd5': md5, 'licenseFile': 'LICENSES/polyhaven.txt',
             'modified': 'Poly Haven tonemapped JPG resized to 2048x1024'}, [(f'sky/{aid}.jpg', jpeg(img, (2048, 1024), 85))])

    for aid, title, name, zsha in TEXTURES:
        got = sha256(open(src(f'ambientcg/{name}.zip'), 'rb').read())
        if got != zsha:
            sys.exit(f'{aid}: zip sha mismatch {got}')
        files = []
        for role, suffix in (('albedo', 'Color'), ('normal', 'NormalGL'), ('rough', 'Roughness')):
            img = Image.open(src(f'ambientcg/{name}/{name}_1K-JPG_{suffix}.jpg'))
            files.append((f'textures/{aid}_{role}.jpg', jpeg(img, (512, 512), 86)))
        add({'id': aid, 'kind': 'texture', 'title': title, 'author': 'ambientCG', 'source': f'https://ambientcg.com/a/{name}',
             'sourceArchiveSha256': zsha, 'sourceFile': f'{name}_1K-JPG.zip (Color, NormalGL, Roughness)', 'licenseFile': 'LICENSES/ambientcg.txt',
             'modified': '1K maps resized to 512x512 JPG'}, files)

    for aid, title, skey, spath in SFX:
        s = SOURCES[skey]
        add({'id': aid, 'kind': 'sfx', 'title': title, 'author': s['author'], 'source': s['page'], 'sourceArchiveSha256': s['sha256'],
             'sourceFile': spath.split('/', 1)[1], 'licenseFile': f'LICENSES/{skey}.txt', 'modified': 'none'},
            [(f'audio/{aid}.ogg', open(src(spath), 'rb').read())])

    manifest = {'version': 1, 'generatedBy': 'tools/godot-engine-runner/scripts/library3d/build_library3d.py', 'policy': 'CC0-1.0 only',
                'assets': assets}
    with open(os.path.join(out_root, 'manifest.json'), 'w') as fh:
        json.dump(manifest, fh, indent=1)
        fh.write('\n')

    # TypeScript mirror (ids as an enum; the catalog test checks it against manifest.json and the files).
    ts = ['/* eslint-disable */', '// GENERATED by tools/godot-engine-runner/scripts/library3d/build_library3d.py - do not edit by hand.',
          "// SINA's vetted CC0 3D asset catalog (see tools/godot-engine-runner/assets/library3d/manifest.json).", '',
          'export const LIBRARY3D_IDS = [']
    for a in assets:
        ts.append(f"  '{a['id']}',")
    ts += ['] as const;', 'export type Library3dId = (typeof LIBRARY3D_IDS)[number];', '',
           "export type Library3dKind = 'character' | 'pickup' | 'obstacle' | 'prop' | 'block' | 'sky' | 'texture' | 'sfx';", '',
           'export interface Library3dEntry {', '  id: Library3dId;', '  kind: Library3dKind;', '  title: string;', '  license: string;', '  source: string;',
           '  files: Array<{ path: string; sha256: string; bytes: number }>;', '  anims?: Record<string, string>;', '}', '',
           'export const LIBRARY3D: Record<Library3dId, Library3dEntry> = {']
    for a in assets:
        files = ', '.join("{ path: '%s', sha256: '%s', bytes: %d }" % (f['path'], f['sha256'], f['bytes']) for f in a['files'])
        anims = (', anims: ' + json.dumps(a['anims']).replace('"', "'")) if a.get('anims') else ''
        title = a['title'].replace("'", "\\'")
        ts.append(f"  {a['id']}: {{ id: '{a['id']}', kind: '{a['kind']}', title: '{title}', license: '{a['license']}', source: '{a['source']}', files: [{files}]{anims} }},")
    ts += ['};', '']
    with open(os.path.join(args.repo, 'backend/src/engine/catalog/library3d.generated.ts'), 'w') as fh:
        fh.write('\n'.join(ts))
    total = sum(f['bytes'] for a in assets for f in a['files'])
    print(f'library3d: {len(assets)} assets, {total / 1048576:.2f} MB')


if __name__ == '__main__':
    main()
