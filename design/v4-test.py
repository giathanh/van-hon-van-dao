"""Puts the owner-approved V4 pictures where the game reads them, in public/assets/v4.

    python design/v4-test.py ../van-hon-van-dao-story-catalog

public/assets/v4 goes to every player with the next asset release: list a picture here only after the owner approved it.
When a newer version is approved, change its path below and run this again. A map file that is not there is skipped and listed.
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'assets/v4'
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

# The male player (b7-nhan-vat-4, 3.5 heads, approved 30/12/2026): frames of the catalog, body with the gripping hand over it.
# Source canvas 1120x720 with the soles at (560, 660); the crop keeps x=560 in the middle, which is where the game puts him.
PLAYER = 'b7-nhan-vat-4/khung'
CROP = (90, 80, 1030, 665)
POSES = {'idle': ('dung', 3), 'walk': ('chay', 6), 'attack': ('chem', 5), 'hurt': ('trung', 1), 'sit': ('thien', 1)}
# Chibi bosses, one standing picture each (chibi-30-3, approved 30/12/2026), by the name of the boss they are. `mirror`: the game expects figures facing right.
CHIBI_BOSSES = {'boss4-11': ('boss-loi-giao', True), 'boss3-12': ('boss-thach-linh', False)}


def player(trial: Path) -> None:
    out = OUT / 'char'
    out.mkdir(parents=True, exist_ok=True)
    for name, (source, count) in POSES.items():
        for i in range(count):
            pic = Image.open(trial / PLAYER / f'{source}-{i}-body.png').convert('RGBA')
            pic.alpha_composite(Image.open(trial / PLAYER / f'{source}-{i}-hand.png').convert('RGBA'))
            pic.crop(CROP).save(out / f'{name}-{i}.webp', quality=92)


def chibi_bosses(trial: Path) -> None:
    """A chibi boss has no other pose yet: the game keeps showing the standing one, so the painted poses are removed."""
    for name, (source, mirror) in CHIBI_BOSSES.items():
        out = OUT / name
        out.mkdir(parents=True, exist_ok=True)
        for old in out.glob('*.webp'):
            old.unlink()
        pic = Image.open(trial / 'chibi-30-3/roi' / f'{source}.png').convert('RGBA')
        (pic.transpose(Image.FLIP_LEFT_RIGHT) if mirror else pic).save(out / 'idle.webp', quality=92)


def main() -> None:
    art = Path(sys.argv[1]) / 'assets' / 'imagegen'
    trial, maps = art / 'sheets/characters/ban-thu', art / 'hieu-ung/ban-do-1'
    jobs: dict[str, Path] = {}
    for mob in sorted((art / 'hieu-ung/quai-v4-5').glob('*/idle.png')):
        for pose in ('idle', 'run', 'windup', 'attack', 'hurt', 'down'):
            jobs[f'{mob.parent.name}/{pose}.webp'] = mob.with_name(f'{pose}.png')
    for prop in sorted((maps / 'props').glob('prop*/prop*.webp')):
        jobs[f'map/{prop.stem}.webp'] = prop
    jobs |= {f'map/{key}.webp': maps / path for key, path in MAPS.items()}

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
    player(trial)
    chibi_bosses(trial)
    # The game asks only for what is listed here.
    files = sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob('*') if p.suffix in ('.webp', '.json') and p.name != 'files.json')
    (OUT / 'files.json').write_text(json.dumps(files))
    print(f'{len(jobs) - len(missing)} pictures in {OUT.relative_to(ROOT)}', *(f'missing: {name}' for name in missing), sep='\n')


main()
