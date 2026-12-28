"""Puts the V4 drafts into public/v4-test/, where the game reads them when it is opened with ?art=v4.

Usage: python design/v4-test.py ../van-hon-van-dao-story-catalog

The drafts are not approved: public/v4-test is gitignored and must stay out of commits, releases and pull requests.
When a newer draft is chosen, change its path below and run this again. A file that is not there is skipped and listed.
"""
import csv
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'v4-test'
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


def main() -> None:
    art = Path(sys.argv[1]) / 'assets' / 'imagegen'
    trial, maps = art / 'sheets/characters/ban-thu', art / 'hieu-ung/ban-do-1'
    jobs: dict[str, Path] = {}
    # The 69 frames of the male player, from the list they were checked with: .../<direction>/.../walk-3.png or .../attack-2.png
    with open(trial / 'v4-nam-kiem-69/kiem.csv', newline='') as rows:
        for row in csv.DictReader(rows):
            src = trial / row['file']
            side = next((d for d in ('down', 'left', 'right', 'up') if d in src.parts), None)
            jobs[f"char/{side + '-' if side else ''}{src.stem}.png"] = src
    for mob in sorted((art / 'hieu-ung/quai-v4-5').glob('*/idle.png')):
        for pose in ('idle', 'run', 'windup', 'attack', 'hurt', 'down'):
            jobs[f'{mob.parent.name}/{pose}.png'] = mob.with_name(f'{pose}.png')
    for prop in sorted((maps / 'props').glob('prop*/prop*.webp')):
        jobs[f'map/{prop.stem}.webp'] = prop
    jobs |= {f'map/{key}.webp': maps / path for key, path in MAPS.items()}
    jobs |= {f'chieu/{frame.name}': frame for frame in sorted((art / 'chieu').glob('*.webp'))}

    missing = [name for name, src in jobs.items() if not src.exists()]
    for name, src in jobs.items():
        if name in missing:
            continue
        out = OUT / name
        out.parent.mkdir(parents=True, exist_ok=True)
        if out.suffix == src.suffix:
            out.write_bytes(src.read_bytes())
        else:
            Image.open(src).convert('RGB').save(out, quality=92)
    print(f'{len(jobs) - len(missing)} pictures in {OUT.relative_to(ROOT)}', *(f'missing: {name}' for name in missing), sep='\n')


main()
