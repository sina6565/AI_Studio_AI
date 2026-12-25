#!/usr/bin/env python3
"""Plan the SINA game library: walk the downloaded CC0 sources and produce
  plan/jobs.json  - file jobs (optimize GLB, combine rig+anims, copy, transcode)
  plan/items.json - manifest items (without final sizes)
  plan/packs.json - pack records (licence, source, author)
Run from the work dir (GAMELIB_WORK, default: current dir). Paths come from the environment:
  GAMELIB_SRC   downloaded sources (default ./src)
  GAMELIB_X     extracted Kenney zips (default ./x)
  GAMELIB_STAGE output tree uploaded to Hugging Face (default ./stage)
  GAMELIB_PH_META folder with Poly Haven ph_h.json/ph_t.json/ph_m.json (default ./src/ph)
See docs/GAME_LIBRARY.md.
"""
import json, os, re, glob
os.chdir(os.environ.get('GAMELIB_WORK', os.getcwd()))

X = os.path.abspath(os.environ.get('GAMELIB_X', 'x'))
SRC = os.path.abspath(os.environ.get('GAMELIB_SRC', 'src'))
OUT = os.path.abspath(os.environ.get('GAMELIB_STAGE', 'stage'))
PH_META = os.path.abspath(os.environ.get('GAMELIB_PH_META', os.path.join(SRC, 'ph')))
packs, items, jobs = {}, [], []
seen_ids = set()

CC0 = ('CC0-1.0', 'https://creativecommons.org/publicdomain/zero/1.0/')
OFL = ('OFL-1.1', 'https://openfontlicense.org/open-font-license-official-text/')

def pack(pid, name, source, author, lic=CC0, note=None):
    packs[pid] = {'id': pid, 'name': name, 'source': source, 'author': author,
                  'licence': lic[0], 'licenceUrl': lic[1], **({'note': note} if note else {})}

STOP = {'a', 'b', 'c', 'd', 'e', 'f', 'g', 'the', 'of', 'and', 'format', 'glb', 'png', 'ogg', 'k', 'jpg', 'small', 'large', 'medium'}
def words(s):
    s = re.sub(r'([a-z])([A-Z])', r'\1 \2', s)
    toks = re.split(r'[^A-Za-z]+', s.lower())
    return [t for t in toks if len(t) > 1 and t not in STOP]

def slug(s):
    s = re.sub(r'([a-z])([A-Z])', r'\1-\2', s)
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def add_item(it):
    base = it['id']; n = 2
    while it['id'] in seen_ids:
        it['id'] = f'{base}-{n}'; n += 1
    seen_ids.add(it['id'])
    it['tags'] = sorted(set(t for t in it['tags'] if t))[:24]
    items.append(it)

def kenney_lic_ok(p):
    lic = [f for f in glob.glob(f'{X}/{p}/*') + glob.glob(f'{X}/{p}/*/*') if os.path.basename(f).lower() == 'license.txt']
    if not lic:
        return False
    return 'CC0' in open(lic[0], encoding='utf8', errors='ignore').read()

def kpack(p, title):
    assert kenney_lic_ok(p), f'no CC0 licence file in {p}'
    pack(f'kenney-{p}', f'Kenney {title}', f'https://kenney.nl/assets/{p}', 'Kenney (www.kenney.nl)')
    return f'kenney-{p}'

# ---------------------------------------------------------------- 3D kits
VEHICLE_WORDS = {'car', 'truck', 'van', 'taxi', 'police', 'ambulance', 'firetruck', 'sedan', 'suv', 'tractor', 'kart', 'hatchback', 'delivery', 'race', 'craft', 'ship', 'boat', 'train', 'bus', 'monorail', 'rover', 'garbage'}
KITS = {
    # slug: (title, default category, style tags)
    'car-kit': ('Car Kit', 'vehicle', ['lowpoly', 'city', 'road']),
    'racing-kit': ('Racing Kit', 'environment', ['lowpoly', 'racing', 'track']),
    'toy-car-kit': ('Toy Car Kit', 'vehicle', ['lowpoly', 'toy', 'cartoon']),
    'building-kit': ('Building Kit', 'environment', ['lowpoly', 'building', 'modular']),
    'castle-kit': ('Castle Kit', 'environment', ['lowpoly', 'medieval', 'castle']),
    'city-kit-commercial': ('City Kit (Commercial)', 'environment', ['lowpoly', 'city', 'building']),
    'city-kit-roads': ('City Kit (Roads)', 'environment', ['lowpoly', 'city', 'road']),
    'city-kit-suburban': ('City Kit (Suburban)', 'environment', ['lowpoly', 'city', 'house']),
    'fantasy-town-kit': ('Fantasy Town Kit', 'environment', ['lowpoly', 'fantasy', 'town', 'medieval']),
    'graveyard-kit': ('Graveyard Kit', 'environment', ['lowpoly', 'horror', 'graveyard', 'halloween']),
    'hexagon-kit': ('Hexagon Kit', 'environment', ['lowpoly', 'hex', 'strategy', 'tile']),
    'mini-arena': ('Mini Arena', 'environment', ['lowpoly', 'arena', 'fight']),
    'mini-dungeon': ('Mini Dungeon', 'environment', ['lowpoly', 'dungeon', 'fantasy']),
    'modular-space-kit': ('Modular Space Kit', 'environment', ['lowpoly', 'scifi', 'space', 'interior', 'room']),
    'nature-kit': ('Nature Kit', 'environment', ['lowpoly', 'nature', 'outdoor']),
    'pirate-kit': ('Pirate Kit', 'environment', ['lowpoly', 'pirate', 'island']),
    'platformer-kit': ('Platformer Kit', 'environment', ['lowpoly', 'platformer', 'cartoon']),
    'prototype-kit': ('Prototype Kit', 'environment', ['lowpoly', 'prototype', 'greybox']),
    'space-kit': ('Space Kit', 'environment', ['lowpoly', 'scifi', 'space']),
    'furniture-kit': ('Furniture Kit', 'environment', ['lowpoly', 'interior', 'room', 'furniture', 'house']),
    'blaster-kit': ('Blaster Kit', 'prop', ['lowpoly', 'weapon', 'scifi', 'gun']),
    'food-kit': ('Food Kit', 'prop', ['lowpoly', 'food']),
    'survival-kit': ('Survival Kit', 'prop', ['lowpoly', 'survival', 'camping']),
}

def preview_for(p, name):
    for cand in (f'{X}/{p}/Previews/{name}.png', f'{X}/{p}/Isometric/{name}_NE.png', f'{X}/{p}/Isometric/{name}_SE.png'):
        if os.path.exists(cand):
            return cand
    return None

def add_model(pid, p, f, cat, tags, sub, animated=False, extra=None):
    name = os.path.splitext(os.path.basename(f))[0]
    path = f'models/{cat}/{p}/{slug(name)}.glb'
    jobs.append({'kind': 'glb', 'in': f, 'out': f'{OUT}/{path}', 'animated': animated})
    it = {'id': f'{p}-{slug(name)}', 'name': name.replace('_', ' ').replace('-', ' '), 'kind': 'model', 'category': cat,
          'subcategory': sub, 'pack': pid, 'file': path, 'format': 'glb', 'tags': tags + words(name) + [cat, 'kenney', '3d']}
    pv = preview_for(p, name)
    if pv:
        ppath = f'previews/{p}/{slug(name)}.webp'
        jobs.append({'kind': 'preview', 'in': pv, 'out': f'{OUT}/{ppath}'})
        it['preview'] = ppath
    if extra:
        it.update(extra)
    add_item(it)

for p, (title, cat, style) in KITS.items():
    pid = kpack(p, title)
    files = sorted(glob.glob(f'{X}/{p}/Models/GLB format/*.glb') + glob.glob(f'{X}/{p}/Models/GLTF format/*.glb'))
    for f in files:
        name = os.path.splitext(os.path.basename(f))[0]
        w = set(words(name))
        c = cat
        if p in ('racing-kit', 'space-kit', 'pirate-kit', 'car-kit') :
            if w & VEHICLE_WORDS and not (w & {'garage', 'pits', 'hangar', 'track', 'road', 'debris', 'wheel', 'cone', 'box', 'flag', 'dock', 'cannon'}):
                c = 'vehicle'
            elif p == 'car-kit':
                c = 'prop'
        add_model(pid, p, f, c, style + [p.replace('-kit', '')], sub=p)

# ---------------------------------------------------------------- characters
ANIM_STD = {  # canonical action -> clip name, per family
    'blocky': {'idle': 'idle', 'walk': 'walk', 'run': 'sprint', 'punch': 'attack-melee-right', 'kick': 'attack-kick-right', 'hit': 'hit', 'death': 'die'},
    'mini': {'idle': 'idle', 'walk': 'walk', 'run': 'sprint', 'jump': 'jump', 'punch': 'attack-melee-right', 'kick': 'attack-kick-right', 'hit': 'hit', 'death': 'die'},
    'animated': {'idle': 'Idle', 'walk': 'Walk', 'run': 'Run', 'jump': 'Jump', 'punch': 'Punch', 'kick': 'Kick', 'hit': 'Hit', 'death': 'Death', 'attack': 'Attack', 'shoot': 'Shoot', 'crouch': 'Crouch'},
    'robot': {'idle': 'Idle', 'walk': 'Walking', 'run': 'Running', 'jump': 'Jump', 'punch': 'Punch', 'hit': 'Hit', 'death': 'Death'},
}

pid = kpack('blocky-characters', 'Blocky Characters')
for f in sorted(glob.glob(f'{X}/blocky-characters/Models/GLB format/*.glb')):
    add_model(pid, 'blocky-characters', f, 'character', ['blocky', 'voxel', 'humanoid', 'animated', 'fighter'], 'blocky', animated=True,
              extra={'rig': 'node-hierarchy', 'animations': ANIM_STD['blocky'], 'addHitClip': True})
pid = kpack('mini-characters', 'Mini Characters')
for f in sorted(glob.glob(f'{X}/mini-characters/Models/GLB format/*.glb')):
    n = os.path.basename(f)
    if n.startswith('character-'):
        add_model(pid, 'mini-characters', f, 'character', ['mini', 'chibi', 'humanoid', 'animated', 'rigged', 'skinned', 'fighter'], 'mini', animated=True,
                  extra={'rig': 'skinned', 'animations': ANIM_STD['mini'], 'addHitClip': True})
    else:
        add_model(pid, 'mini-characters', f, 'prop', ['mini', 'accessory'], 'mini-characters')

# Kenney Animated Characters: rig + separate clips -> one combined GLB per skin
for p, title, skins in (
    ('animated-characters-protagonists', 'Animated Characters Protagonists',
     {'adventurer': 'character-medium', 'criminal-masculine': 'character-large', 'cyborg-feminine': 'character-feminine',
      'skater-feminine': 'character-feminine', 'skater-masculine': 'character-medium'}),
    ('animated-characters-retro', 'Animated Characters Retro',
     {'human-feminine': 'character-feminine', 'human-masculine': 'character-medium', 'shadow-creature': 'character-large',
      'zombie-feminine': 'character-feminine', 'zombie-masculine': 'character-medium'}),
):
    pid = kpack(p, title)
    anims = sorted(glob.glob(f'{X}/{p}/Animations/GLB format/*.glb'))
    for skin, model in skins.items():
        path = f'models/character/{p}/{skin}.glb'
        jobs.append({'kind': 'combine', 'model': f'{X}/{p}/Models/GLB format/{model}.glb', 'anims': anims,
                     'skin': f'{X}/{p}/Skins/{skin}.png', 'out': f'{OUT}/{path}', 'hit': True})
        ppath = f'previews/{p}/{skin}.webp'
        jobs.append({'kind': 'preview', 'in': f'{X}/{p}/Skins/{skin}.png', 'out': f'{OUT}/{ppath}'})
        add_item({'id': f'{p}-{skin}', 'name': f'{skin.replace("-", " ")} ({model.replace("character-", "")} rig)', 'kind': 'model',
                  'category': 'character', 'subcategory': 'humanoid-rigged', 'pack': pid, 'file': path, 'format': 'glb', 'preview': ppath,
                  'rig': 'skinned', 'animations': ANIM_STD['animated'],
                  'tags': ['humanoid', 'rigged', 'skinned', 'animated', 'fighter', 'kenney', '3d', 'character'] + words(skin) + words(p)})

pack('three-robot-expressive', 'RobotExpressive (three.js examples)',
     'https://github.com/mrdoob/three.js/tree/r170/examples/models/gltf/RobotExpressive', 'Tomás Laulhé (Quaternius); modifications by Don McCurdy')
jobs.append({'kind': 'glb', 'in': f'{SRC}/three/RobotExpressive.glb', 'out': f'{OUT}/models/character/robot-expressive/robot-expressive.glb', 'animated': True, 'hitBones': ['Torso', 'Abdomen', 'Head']})
add_item({'id': 'robot-expressive', 'name': 'Robot Expressive', 'kind': 'model', 'category': 'character', 'subcategory': 'robot', 'pack': 'three-robot-expressive',
          'file': 'models/character/robot-expressive/robot-expressive.glb', 'format': 'glb', 'rig': 'skinned', 'animations': ANIM_STD['robot'], 'addHitClip': True,
          'tags': ['robot', 'rigged', 'skinned', 'animated', 'fighter', 'mascot', 'character', '3d', 'morph', 'expressions']})

# ---------------------------------------------------------------- Poly Haven models
pack('polyhaven-models', 'Poly Haven models', 'https://polyhaven.com/models', 'Poly Haven contributors')
pack('polyhaven-hdris', 'Poly Haven HDRIs', 'https://polyhaven.com/hdris', 'Poly Haven contributors')
pack('polyhaven-textures', 'Poly Haven textures', 'https://polyhaven.com/textures', 'Poly Haven contributors')
PH = {t: json.load(open(os.path.join(PH_META, f'ph_{t}.json'))) for t in 'htm'}
sel = json.load(open('ph_selection.json'))
for a in sel['models']:
    meta = PH['m'][a]
    cats = [c.lower() for c in meta.get('categories', [])]
    cat = 'environment' if ('nature' in cats or 'plants' in cats or 'rocks' in cats) else ('vehicle' if 'vehicles' in cats else 'prop')
    path = f'models/{cat}/polyhaven/{slug(a)}.glb'
    jobs.append({'kind': 'glb', 'in': f'{SRC}/ph/models/{a}/{a}.gltf', 'out': f'{OUT}/{path}', 'animated': False, 'maxTex': 1024})
    ppath = f'previews/polyhaven/{slug(a)}.webp'
    jobs.append({'kind': 'fetch', 'url': f'https://cdn.polyhaven.com/asset_img/thumbs/{a}.png?width=256&height=256&format=webp', 'out': f'{OUT}/{ppath}'})
    add_item({'id': f'polyhaven-{slug(a)}', 'name': meta['name'], 'kind': 'model', 'category': cat, 'subcategory': 'realistic-pbr', 'pack': 'polyhaven-models',
              'source': f'https://polyhaven.com/a/{a}', 'author': ', '.join(meta.get('authors', {}).keys()), 'file': path, 'format': 'glb', 'preview': ppath,
              'tags': ['realistic', 'pbr', 'photoscan', '3d', cat] + [t.lower() for t in meta.get('tags', [])] + cats})

# ---------------------------------------------------------------- textures
for a in sel['textures']:
    meta = PH['t'][a]
    d = f'{SRC}/ph/tex/{a}'
    maps = {}
    for key, mp in (('albedo', 'Diffuse'), ('normal', 'nor_gl'), ('roughness', 'Rough'), ('ao', 'AO'), ('arm', 'arm')):
        fs = glob.glob(f'{d}/{a}_{mp}_1k.*')
        if fs:
            ext = os.path.splitext(fs[0])[1]
            path = f'textures/polyhaven/{slug(a)}/{slug(a)}-{key}-1k{ext}'
            maps[key] = (fs[0], path)
    if 'albedo' not in maps:
        print('skip texture without albedo', a); continue
    for key, (src_, path) in list(maps.items()):
        jobs.append({'kind': 'copy', 'in': src_, 'out': f'{OUT}/{path}'})
        maps[key] = path
    ppath = f'previews/polyhaven-tex/{slug(a)}.webp'
    jobs.append({'kind': 'fetch', 'url': f'https://cdn.polyhaven.com/asset_img/thumbs/{a}.png?width=256&height=256&format=webp', 'out': f'{OUT}/{ppath}'})
    add_item({'id': f'polyhaven-tex-{slug(a)}', 'name': meta['name'], 'kind': 'texture', 'category': 'texture', 'subcategory': 'pbr-1k', 'pack': 'polyhaven-textures',
              'source': f'https://polyhaven.com/a/{a}', 'author': ', '.join(meta.get('authors', {}).keys()), 'file': maps['albedo'], 'files': maps,
              'format': 'jpg', 'preview': ppath, 'resolution': 1024,
              'tags': ['pbr', 'material', 'texture', 'seamless', 'realistic'] + [t.lower() for t in meta.get('tags', [])] + [c.lower() for c in meta.get('categories', [])]})

pack('ambientcg', 'ambientCG materials', 'https://ambientcg.com/', 'Lennart Demes (ambientCG)')
acg = json.load(open('acg_selection.json'))
for a, meta in acg.items():
    d = f'{SRC}/acg/{a}'
    maps = {}
    for key, suf in (('albedo', 'Color'), ('normal', 'NormalGL'), ('roughness', 'Roughness'), ('ao', 'AmbientOcclusion'), ('metalness', 'Metalness')):
        fs = glob.glob(f'{d}/{a}_1K-JPG_{suf}.jpg')
        if fs:
            path = f'textures/ambientcg/{slug(a)}/{slug(a)}-{key}-1k.jpg'
            jobs.append({'kind': 'copy', 'in': fs[0], 'out': f'{OUT}/{path}'})
            maps[key] = path
    pv = glob.glob(f'{d}/{a}.png')
    it = {'id': f'ambientcg-{slug(a)}', 'name': meta.get('name') or a, 'kind': 'texture', 'category': 'texture', 'subcategory': 'pbr-1k', 'pack': 'ambientcg',
          'source': f'https://ambientcg.com/view?id={a}', 'file': maps['albedo'], 'files': maps, 'format': 'jpg', 'resolution': 1024,
          'tags': ['pbr', 'material', 'texture', 'seamless', meta['cat'].lower()] + [t.lower() for t in meta.get('tags', []) if not t.isdigit()]}
    if pv:
        ppath = f'previews/ambientcg/{slug(a)}.webp'
        jobs.append({'kind': 'preview', 'in': pv[0], 'out': f'{OUT}/{ppath}'})
        it['preview'] = ppath
    add_item(it)

# ---------------------------------------------------------------- HDRIs
for i, a in enumerate(sel['hdris']):
    meta = PH['h'][a]
    files = {'1k': f'hdri/polyhaven/{slug(a)}-1k.hdr'}
    jobs.append({'kind': 'copy', 'in': f'{SRC}/ph/hdri/{a}_1k.hdr', 'out': f'{OUT}/{files["1k"]}'})
    if os.path.exists(f'{SRC}/ph/hdri/{a}_2k.hdr'):
        files['2k'] = f'hdri/polyhaven/{slug(a)}-2k.hdr'
        jobs.append({'kind': 'copy', 'in': f'{SRC}/ph/hdri/{a}_2k.hdr', 'out': f'{OUT}/{files["2k"]}'})
    ppath = f'previews/polyhaven-hdri/{slug(a)}.webp'
    jobs.append({'kind': 'fetch', 'url': f'https://cdn.polyhaven.com/asset_img/thumbs/{a}.png?width=256&height=128&format=webp', 'out': f'{OUT}/{ppath}'})
    add_item({'id': f'polyhaven-hdri-{slug(a)}', 'name': meta['name'], 'kind': 'hdri', 'category': 'hdri', 'subcategory': 'equirectangular', 'pack': 'polyhaven-hdris',
              'source': f'https://polyhaven.com/a/{a}', 'author': ', '.join(meta.get('authors', {}).keys()), 'file': files['1k'], 'files': files, 'format': 'hdr', 'preview': ppath,
              'tags': ['hdri', 'skybox', 'environment-map', 'lighting', 'sky'] + [t.lower() for t in meta.get('tags', [])] + [c.lower() for c in meta.get('categories', [])]})

# ---------------------------------------------------------------- 2D sprites / UI
SPRITE_PACKS = {
    # slug: (title, category, include-globs relative to pack, tags)
    'ui-pack': ('UI Pack', 'ui', ['PNG/Blue/Default/*.png', 'PNG/Grey/Default/*.png', 'PNG/Extra/Default/*.png'], ['ui', 'button', 'panel', 'interface']),
    'ui-pack-sci-fi': ('UI Pack (Sci-Fi)', 'ui', ['PNG/Blue/Default/*.png', 'PNG/Extra/Default/*.png'], ['ui', 'scifi', 'hud', 'interface']),
    'ui-pack-rpg-expansion': ('UI Pack (RPG Expansion)', 'ui', ['PNG/*.png', 'Spritesheet/*'], ['ui', 'rpg', 'fantasy', 'interface']),
    'game-icons': ('Game Icons', 'ui', ['PNG/White/1x/*.png', 'Spritesheet/*'], ['icon', 'ui', 'interface']),
    'cursor-pack': ('Cursor Pack', 'ui', ['PNG/Basic/Default/*.png'], ['cursor', 'pointer', 'ui']),
    'emotes-pack': ('Emotes Pack', 'sprite', ['PNG/Pixel/Style 1/*.png', 'Spritesheets/*'], ['emote', 'emoji', 'speech']),
    'board-game-icons': ('Board Game Icons', 'ui', ['PNG/Default (64px)/*.png'], ['icon', 'boardgame', 'dice', 'card']),
    'playing-cards-pack': ('Playing Cards Pack', 'sprite', ['PNG/Cards (medium)/*.png'], ['card', 'playing-card', 'casino']),
    'particle-pack': ('Particle Pack', 'sprite', ['PNG (Transparent)/*.png'], ['particle', 'vfx', 'effect']),
    'pixel-platformer': ('Pixel Platformer', 'sprite', ['Tiles/*.png', 'Tiles/Characters/*.png', 'Tiles/Backgrounds/*.png', 'Tilemap/*.png'], ['pixel', 'platformer', 'tile', 'retro']),
    'tiny-dungeon': ('Tiny Dungeon', 'sprite', ['Tiles/*.png', 'Tilemap/*.png'], ['pixel', 'dungeon', 'tile', 'rpg', 'retro']),
    'new-platformer-pack': ('New Platformer Pack', 'sprite', ['Sprites/Tiles/Default/*.png', 'Sprites/Enemies/Default/*.png', 'Sprites/Characters/Default/*.png', 'Sprites/Backgrounds/Default/*.png', 'Spritesheets/*'], ['platformer', 'cartoon', 'tile']),
    'top-down-shooter': ('Top-Down Shooter', 'sprite', ['PNG/[!T]*/*.png', 'Spritesheet/*', 'Tilesheet/*'], ['topdown', 'shooter', 'character']),
    'input-prompts': ('Input Prompts', 'ui', ['Keyboard & Mouse/Default/*.png', 'Xbox Series/Default/*.png', 'Playstation Series/Default/*.png', 'Touch/Default/*.png'], ['input', 'prompt', 'controller', 'keyboard', 'ui']),
}
for p, (title, cat, globs_, tags) in SPRITE_PACKS.items():
    pid = kpack(p, title)
    files = []
    for g in globs_:
        files += [f for f in glob.glob(f'{X}/{p}/{g}') if os.path.isfile(f) and f.lower().endswith(('.png', '.xml', '.json'))]
    files = sorted(set(files))
    if p == 'input-prompts' and not files:
        files = sorted(glob.glob(f'{X}/{p}/*/Default/*.png'))[:400]
    for f in files:
        rel = os.path.relpath(f, f'{X}/{p}')
        name, ext = os.path.splitext(os.path.basename(f))
        sub = slug(os.path.dirname(rel)) or 'root'
        path = f'{cat}/{p}/{sub}/{slug(name)}{ext.lower()}'
        jobs.append({'kind': 'copy', 'in': f, 'out': f'{OUT}/{path}'})
        isatlas = ext.lower() in ('.xml', '.json')
        it = {'id': f'{p}-{sub}-{slug(name)}', 'name': name, 'kind': 'atlas' if isatlas else 'image', 'category': cat,
              'subcategory': 'spritesheet' if ('sheet' in rel.lower() or 'tilemap' in rel.lower()) else sub, 'pack': pid, 'file': path, 'format': ext.lower().lstrip('.'),
              'tags': tags + words(name) + words(os.path.dirname(rel)) + ['2d', 'kenney']}
        if not isatlas:
            it['preview'] = path
        add_item(it)

# ---------------------------------------------------------------- audio
SFX = {
    'impact-sounds': ('Impact Sounds', ['impact', 'hit', 'footstep']),
    'interface-sounds': ('Interface Sounds', ['ui', 'interface', 'click']),
    'ui-audio': ('UI Audio', ['ui', 'click', 'switch']),
    'sci-fi-sounds': ('Sci-Fi Sounds', ['scifi', 'laser', 'explosion']),
    'digital-audio': ('Digital Audio', ['digital', 'retro', 'powerup', 'laser']),
    'rpg-audio': ('RPG Audio', ['rpg', 'fantasy', 'foley']),
    'casino-audio': ('Casino Audio', ['casino', 'card', 'chip', 'dice']),
}
for p, (title, tags) in SFX.items():
    pid = kpack(p, title)
    for f in sorted(glob.glob(f'{X}/{p}/Audio/*.ogg')):
        name = os.path.splitext(os.path.basename(f))[0]
        path = f'audio/sfx/{p}/{slug(name)}.ogg'
        jobs.append({'kind': 'copy', 'in': f, 'out': f'{OUT}/{path}'})
        w = words(name)
        extra = []
        if {'footstep', 'footsteps'} & set(w): extra.append('footstep')
        if {'punch', 'impact'} & set(w): extra += ['hit', 'punch']
        if {'explosion', 'explosions'} & set(w): extra.append('explosion')
        add_item({'id': f'sfx-{p}-{slug(name)}', 'name': name, 'kind': 'audio', 'category': 'sfx', 'subcategory': p.replace('-sounds', '').replace('-audio', ''),
                  'pack': pid, 'file': path, 'format': 'ogg', 'tags': tags + w + extra + ['sound', 'sfx', 'kenney']})
for p, sub in (('ui-pack', 'Sounds'), ('new-platformer-pack', 'Sounds')):
    for f in sorted(glob.glob(f'{X}/{p}/{sub}/*.ogg')):
        name = os.path.splitext(os.path.basename(f))[0]
        path = f'audio/sfx/{p}/{slug(name)}.ogg'
        jobs.append({'kind': 'copy', 'in': f, 'out': f'{OUT}/{path}'})
        add_item({'id': f'sfx-{p}-{slug(name)}', 'name': name, 'kind': 'audio', 'category': 'sfx', 'subcategory': p, 'pack': f'kenney-{p}', 'file': path,
                  'format': 'ogg', 'tags': words(name) + words(p) + ['sound', 'sfx', 'kenney']})
pid = kpack('music-jingles', 'Music Jingles')
for f in sorted(glob.glob(f'{X}/music-jingles/Audio/*/*.ogg')):
    name = os.path.splitext(os.path.basename(f))[0]
    grp = slug(os.path.basename(os.path.dirname(f)))
    path = f'audio/music/jingles/{grp}/{slug(name)}.ogg'
    jobs.append({'kind': 'copy', 'in': f, 'out': f'{OUT}/{path}'})
    add_item({'id': f'jingle-{grp}-{slug(name)}', 'name': name, 'kind': 'audio', 'category': 'music', 'subcategory': 'jingle', 'pack': pid, 'file': path, 'format': 'ogg', 'loop': False,
              'tags': ['jingle', 'stinger', 'music', 'win', 'lose', 'kenney'] + words(grp) + words(name)})

# OpenGameArt CC0 music loops (picked by hand from the CC0 + music + "loop" search)
OGA_PICK = {
    # slug: (file basename substring, mood tags)
    'fast-fight-battle-music-looped': ('fight_looped', ['battle', 'fight', 'action', 'fast']),
    'determined-pursuit-epic-orchestra-loop': ('determined_pursuit_loop', ['epic', 'orchestra', 'battle', 'boss']),
    'menu-music': ('awesomeness', ['menu', 'title', 'upbeat']),
    '8bit-title-screen': ('8Bit', ['menu', 'title', 'chiptune', '8bit']),
    'snowfall': ('Looped', ['calm', 'piano', 'waltz', 'winter']),
    'the-field-of-dreams': ('the_field_of_dreams', ['calm', 'exploration', 'peaceful']),
    'adventure-time': ('adventuring_song', ['adventure', 'exploration', 'happy']),
    'happy-adventure-loop': ('happy_adveture', ['happy', 'adventure', 'casual']),
    'creepy': ('CrEEP.ogg', ['horror', 'creepy', 'dark']),
    'dungeon-ambience': ('dungeon002', ['dungeon', 'ambience', 'dark']),
    'space-music-out-there': ('OutThere', ['space', 'scifi', 'ambient']),
    'medieval-the-old-tower-inn': ('The_Old_Tower_Inn', ['medieval', 'tavern', 'fantasy']),
    'medieval-the-bards-tale': ('The_Bards_Tale', ['medieval', 'fantasy', 'bard']),
    'bossa-nova': ('Bossa', ['chill', 'bossa', 'chiptune']),
    'zombies-march': ('ZombiesAreComing', ['horror', 'zombie', 'march']),
    'insistent-background-loop': ('Insistent', ['tension', 'action', 'background']),
    'searching': ('Searching', ['mystery', 'exploration']),
    'eye-of-the-storm': ('Eye', ['action', 'tension', 'chiptune']),
    'tower-defense-theme': ('TowerDefense', ['strategy', 'tower-defense', 'upbeat']),
    'happy-synths-loop-with-slight-christmas-feeling': ('Christmas', ['happy', 'christmas', 'synth', 'casual']),
}
oga = {r['slug']: r for r in json.load(open('oga_music.json'))}
for s, (needle, mood) in OGA_PICK.items():
    r = oga[s]
    assert 'CC0' in r['licenses'], s
    fs = [f for f in r['files'] if needle.lower() in f['url'].lower() and re.search(r'\.(ogg|mp3|wav)$', f['url'], re.I)]
    if not fs:
        print('WARN no file', s); continue
    f = fs[0]
    pid = f'oga-{s}'
    pack(pid, f'OpenGameArt: {r["title"]}', f'https://opengameart.org/content/{s}', r['author'],
         note='Multi-licensed on OpenGameArt; used under the CC0 option.' if len(r['licenses']) > 1 else None)
    path = f'audio/music/loops/{s}.ogg'
    jobs.append({'kind': 'audio', 'url': f['url'], 'out': f'{OUT}/{path}'})
    add_item({'id': f'music-{s}', 'name': r['title'], 'kind': 'audio', 'category': 'music', 'subcategory': 'loop', 'pack': pid, 'file': path, 'format': 'ogg', 'loop': True,
              'tags': ['music', 'loop', 'bgm'] + mood + [t.lower() for t in r['tags']][:8]})

# ---------------------------------------------------------------- fonts
pid = kpack('kenney-fonts', 'Kenney Fonts')
for f in sorted(glob.glob(f'{X}/kenney-fonts/Fonts/*.ttf')):
    name = os.path.splitext(os.path.basename(f))[0]
    path = f'fonts/kenney/{slug(name)}.ttf'
    jobs.append({'kind': 'copy', 'in': f, 'out': f'{OUT}/{path}'})
    add_item({'id': f'font-{slug(name)}', 'name': name, 'kind': 'font', 'category': 'font', 'subcategory': 'latin-display', 'pack': pid, 'file': path, 'format': 'ttf',
              'scripts': ['latin'], 'tags': ['font', 'latin', 'display', 'game', 'kenney'] + words(name)})
pack('vazirmatn', 'Vazirmatn v33.003', 'https://github.com/rastikerdar/vazirmatn', 'Saber Rastikerdar and the Vazirmatn Project Authors', lic=OFL,
     note='SIL OFL 1.1: free for commercial use and embedding in games/apps; the font itself may not be sold on its own.')
VZ = f'{SRC}/fonts/vazirmatn/fonts/webfonts'
for w in ['Regular', 'Medium', 'Bold', 'Black', '[wght]']:
    fn = f'Vazirmatn-{w}.woff2' if w != '[wght]' else 'Vazirmatn[wght].woff2'
    nm = 'variable' if w == '[wght]' else w.lower()
    path = f'fonts/vazirmatn/vazirmatn-{nm}.woff2'
    jobs.append({'kind': 'copy', 'in': f'{VZ}/{fn}', 'out': f'{OUT}/{path}'})
    add_item({'id': f'font-vazirmatn-{nm}', 'name': f'Vazirmatn {w}', 'kind': 'font', 'category': 'font', 'subcategory': 'persian-arabic', 'pack': 'vazirmatn',
              'file': path, 'format': 'woff2', 'scripts': ['arabic', 'persian', 'latin'], 'rtl': True,
              'tags': ['font', 'persian', 'farsi', 'arabic', 'rtl', 'ui', 'vazirmatn', 'fa'] + ([nm] if nm != 'variable' else ['variable'])})
jobs.append({'kind': 'copy', 'in': f'{SRC}/fonts/vazirmatn/OFL.txt' if os.path.exists(f'{SRC}/fonts/vazirmatn/OFL.txt') else glob.glob(f'{SRC}/fonts/vazirmatn/**/OFL.txt', recursive=True)[0], 'out': f'{OUT}/fonts/vazirmatn/OFL.txt'})

os.makedirs('plan', exist_ok=True)
json.dump(jobs, open('plan/jobs.json', 'w'))
json.dump(items, open('plan/items.json', 'w'))
json.dump(packs, open('plan/packs.json', 'w'), indent=1)
from collections import Counter
print(len(jobs), 'jobs', len(items), 'items', len(packs), 'packs')
print(Counter(i['category'] for i in items))
print(Counter(j['kind'] for j in jobs))
