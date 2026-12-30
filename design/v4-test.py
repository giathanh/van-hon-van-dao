"""Puts the V4 pictures where the game reads them.

    python design/v4-test.py ../van-hon-van-dao-story-catalog             all drafts, into public/v4-test (?art=v4)
    python design/v4-test.py ../van-hon-van-dao-story-catalog --release   the sets in OFFICIAL, into public/assets/v4 (the normal game)

Drafts are not approved: public/v4-test must stay out of commits, releases and pull requests.
public/assets/v4 goes to every player with the next asset release: add a set to OFFICIAL only after the owner approved it.
When a newer draft is chosen, change its path below and run this again. A file that is not there is skipped and listed.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RELEASE = '--release' in sys.argv
OUT = ROOT / 'public' / ('assets/v4' if RELEASE else 'v4-test')
# Beginnings of the names in the game. The male player ('char/') waits for his new model, #319.
OFFICIAL = ('map/', 'mob', 'boss')
# Backgrounds: chosen in handoff/2026-12-27/muc/03-ban-do.md of the catalog.
MAPS = {
    'nen/sect': 'sect/lan-2/sect.webp',
    'nen/battlefield': 'battlefield/kiem-mep/battlefield.webp',
    'nen/sea': 'sea/sea.webp',
    'nen/chutuoc': 'chutuoc/kiem-mep/chutuoc.webp',
    'nen/tuyetvuc': 'tuyetvuc/lan-2/kiem-mep/tuyetvuc.webp',
    'nen/thienvan': 'thienvan/thienvan.webp',
    'nen/lathien': 'lathien/lathien.webp',
    'nen/dongphugioi': 'dongphugioi/dongphugioi.webp',
    'nen/tiencuong': 'tiencuong/tiencuong.webp',
    'nen/dapthien': 'dapthien/lan-3/ghep-thu.png',
    'nen/cave': 'cave/lan-1/nen-hang.png',
    'ground': 'village/lan-1/ground.jpg',
    'ground-east': 'village/lan-2/ground-east-b.png',
    'prop4-13': 'props/prop4-13/lan-3/thu-2/prop4-13.webp',
}

# The male player. All his pictures get one canvas, so that he keeps his size and his soles when he starts to walk.
FRAME, SOLES = (480, 520), 505
WALKS = {'right': 'b5-nam-di-29-5', 'left': 'b5-nam-di-29-8', 'down': 'b5-nam-di-29-8', 'up': 'b5-nam-di-29-8'}  # 413 px tall, soles at 426 of 444
STANDS, STAND_SCALE, STAND_AT = 'b6-ao-vai-29-14', 0.413, (27, 8)  # 1000 px tall, soles at 1204 of 1240, facing left
WALK_AT = (18, SOLES - 426)
# How he holds each weapon, in pixels of the stand picture. `path`: where its energy runs, ending at the tip that strikes.
# Bow: from limb to limb. Fan: the hinge, then the rim. `upright`: a pole, which keeps its height above the ground while he walks.
HOLDS = {
    'kiem': {'grip': (389, 685), 'path': [(330, 775), (92, 1161)]},
    'dao': {'grip': (385, 685), 'path': [(306, 790), (258, 862), (212, 932), (150, 1003), (107, 1090), (62, 1141)]},
    'thuong': {'grip': (275, 571), 'path': [(272, 205), (272, 73)], 'upright': True},
    'truong': {'grip': (272, 573), 'path': [(284, 285), (286, 195)], 'upright': True},
    'cung': {'grip': (339, 704), 'path': [(105, 515), (140, 560), (175, 640), (245, 678), (339, 704), (420, 780), (490, 800), (560, 775), (630, 780)]},
    'quat': {'grip': (483, 575), 'path': [(483, 568), (306, 575), (323, 485), (386, 405), (475, 384)]},
    'but': {'grip': (640, 708), 'path': [(548, 868), (459, 1018)]},
}
# Middle of the fist that carries it, for each walking picture. Seen from behind, the body hides the weapon.
FISTS = {
    'right': [(172, 243), (183, 246), (233, 246), (278, 212), (308, 188), (291, 212), (224, 240), (189, 244)],
    'left': [(272, 243), (262, 248), (212, 251), (163, 213), (142, 189), (159, 212), (219, 244), (254, 249)],
    'down': [(168, 230), (170, 232), (172, 234), (178, 228), (174, 221), (162, 227), (172, 234), (168, 234)],
    'up': [(275, 252), (279, 240), (275, 242), (275, 230), (266, 228), (271, 233), (277, 243), (278, 250)],
}


def player(trial: Path) -> None:
    """Writes char/: walking (B5), and standing in Áo vải (B6) as body, weapon and the fingers in front of it, with the numbers in hold.json."""
    out = OUT / 'char'
    out.mkdir(parents=True, exist_ok=True)
    for old in [*out.glob('*.png'), *out.glob('*.webp')]:
        old.unlink()

    def framed(pic: Image.Image, at: tuple[int, int]) -> Image.Image:
        frame = Image.new('RGBA', FRAME)
        frame.paste(pic, at)
        return frame

    def layer(weapon: str, *names: str) -> Image.Image:
        whole = Image.new('RGBA', (900, 1240))
        for name in names:
            whole.alpha_composite(Image.open(trial / STANDS / f'{weapon}-{name}.png').convert('RGBA'))
        return framed(whole.resize((round(900 * STAND_SCALE), round(1240 * STAND_SCALE)), Image.LANCZOS), STAND_AT)

    for weapon in HOLDS:
        layer(weapon, 'base', 'back').save(out / f'{weapon}-body.webp', quality=92)
        layer(weapon, 'weapon').save(out / f'{weapon}-weapon.webp', quality=92)
        layer(weapon, 'front').save(out / f'{weapon}-hand.webp', quality=92)
    layer('but', 'base', 'back', 'front').save(out / 'khong-body.webp', quality=92)  # bare hands: both hang open in this one
    for side, folder in WALKS.items():
        for i, fist in enumerate(FISTS[side]):
            pic = Image.open(trial / folder / f'{side}-{i + 1}.png').convert('RGBA')
            framed(pic, WALK_AT).save(out / f'{side}-walk-{i}.webp', quality=92)
            if side != 'up':
                framed(fingers(pic, fist), WALK_AT).save(out / f'{side}-walk-{i}-hand.webp', quality=92)
    stand = lambda p: [round(v * STAND_SCALE + d, 1) for v, d in zip(p, STAND_AT)]
    holds = {name: h | {'grip': stand(h['grip']), 'path': [stand(p) for p in h['path']]} for name, h in HOLDS.items()}
    fists = {side: [[x + WALK_AT[0], y + WALK_AT[1]] for x, y in at] for side, at in FISTS.items()}
    (out / 'hold.json').write_text(json.dumps({'width': FRAME[0], 'holds': holds, 'fists': fists}))


def fingers(pic: Image.Image, fist: tuple[int, int], reach: int = 21) -> Image.Image:
    """Only the skin around the fist and its outline, to lay over the grip."""
    skin = Image.new('L', pic.size)
    for x in range(fist[0] - reach, fist[0] + reach + 1):
        for y in range(fist[1] - reach, fist[1] + reach + 1):
            r, g, b, a = pic.getpixel((x, y))
            if a > 200 and r > 150 and r - b > 45 and r - g > 18 and b > 60:
                skin.putpixel((x, y), 255)
    hand = pic.copy()
    hand.putalpha(Image.composite(pic.getchannel('A'), Image.new('L', pic.size), skin.filter(ImageFilter.MaxFilter(3))))
    return hand


def main() -> None:
    art = Path(sys.argv[1]) / 'assets' / 'imagegen'
    trial, maps = art / 'sheets/characters/ban-thu', art / 'hieu-ung/ban-do-1'
    jobs: dict[str, Path] = {}
    if 'char/'.startswith(OFFICIAL) or not RELEASE:
        player(trial)
    for mob in sorted((art / 'hieu-ung/quai-v4-5').glob('*/idle.png')):
        for pose in ('idle', 'run', 'windup', 'attack', 'hurt', 'down'):
            jobs[f'{mob.parent.name}/{pose}.webp'] = mob.with_name(f'{pose}.png')
    for prop in sorted((maps / 'props').glob('prop*/prop*.webp')):
        jobs[f'map/{prop.stem}.webp'] = prop
    jobs |= {f'map/{key}.webp': maps / path for key, path in MAPS.items()}

    if RELEASE:
        jobs = {name: src for name, src in jobs.items() if name.startswith(OFFICIAL)}
    missing = [name for name, src in jobs.items() if not src.exists()]
    for name, src in jobs.items():
        if name in missing:
            continue
        out = OUT / name
        out.parent.mkdir(parents=True, exist_ok=True)
        if out.suffix == src.suffix:
            out.write_bytes(src.read_bytes())
        else:
            Image.open(src).convert('RGBA').save(out, quality=92)  # an opaque picture is stored without alpha
    # The game asks only for what is listed here.
    files = sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob('*') if p.suffix in ('.webp', '.json') and p.name != 'files.json')
    (OUT / 'files.json').write_text(json.dumps(files))
    print(f'{len(jobs) - len(missing)} pictures in {OUT.relative_to(ROOT)}', *(f'missing: {name}' for name in missing), sep='\n')


main()
