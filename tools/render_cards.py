#!/usr/bin/env python3
"""Render the 50 collection cards' pictures into public/cards/<id>.jpg.

Every picture comes from the Captain Quack Shorts (~/Desktop/claude/youtube_shorts), which is
only read, never written to:
  {"video": name, "t": seconds}  a frame of videos/<name>.mp4 (cut with ffmpeg)
  {"crew": seconds}              "Meet the Crew!" redrawn without its name cards and speech
                                 bubbles (crew.py through pycairo), for the portraits

Optional crop keys (in the source frame's pixels): cx, cy (centre) and w (width). The height
follows the card's shape (CARD_RATIO).

Card list: src/game/card-list.json (shared with the app).

  /opt/homebrew/bin/python3 tools/render_cards.py            # all cards
  /opt/homebrew/bin/python3 tools/render_cards.py c05 g01    # just these
  /opt/homebrew/bin/python3 tools/render_cards.py --sheet    # also a contact sheet to check by eye
"""
import json
import os
import subprocess
import sys
import tempfile

SHORTS = os.path.expanduser('~/Desktop/claude/youtube_shorts')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
OUT = os.path.join(ROOT, 'public', 'cards')
LIST = os.path.join(ROOT, 'src', 'game', 'card-list.json')
CARD_W, CARD_RATIO = 400, 1.4                     # the picture's width and height/width
CARD_H = round(CARD_W * CARD_RATIO)


def crop_box(src, fw, fh):
    """The crop (x, y, w, h) inside a fw x fh frame, kept inside the frame."""
    w = src.get('w', min(fw, fh / CARD_RATIO))
    if src.get('crew') is not None:
        w = src.get('w', 760)                     # portraits: closer in on the friend
    h = w * CARD_RATIO
    cx = src.get('cx', fw / 2)
    cy = src.get('cy', 1100 if src.get('crew') is not None else fh / 2)
    x = min(max(cx - w / 2, 0), fw - w)
    y = min(max(cy - h / 2, 0), fh - h)
    return round(x), round(y), round(w), round(h)


def probe(path):
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                   'stream=width,height', '-of', 'csv=p=0', path], text=True)
    w, h = out.strip().split(',')
    return int(w), int(h)


def to_jpg(frame_args, fw, fh, src, out):
    x, y, w, h = crop_box(src, fw, fh)
    subprocess.check_call(['ffmpeg', '-loglevel', 'error', '-y', *frame_args, '-frames:v', '1',
                           '-vf', f'crop={w}:{h}:{x}:{y},scale={CARD_W}:{CARD_H}:flags=lanczos',
                           '-q:v', '4', out])


_crew = None


def crew_frame(t, path):
    global _crew
    if _crew is None:
        sys.path.insert(0, SHORTS)
        cwd = os.getcwd()
        os.chdir(SHORTS)                          # the Shorts scripts read their files relative to here
        try:
            import crew
            import mono
        finally:
            os.chdir(cwd)
        _crew = (crew, mono)
    C, M = _crew
    surf, ctx = M.new_surface()
    sc, t0 = C.scene(t)
    col = C.BG[sc]
    if sc == 'shark':
        col = C.mix('#E8604F', C.BG['shark'], C.prog(t, C.T_CALM, C.T_CALM + 0.4))
    C.backdrop(ctx, t, col)
    ctx.save()
    C.apply_cam(ctx, t)
    C.floor(ctx, col)
    C.DRAW[sc](ctx, t, t0)
    ctx.restore()
    if sc == 'smith':
        C.water(ctx, t)
    surf.write_to_png(path)
    return surf.get_width(), surf.get_height()


def render(card, tmp):
    src = card['src']
    out = os.path.join(OUT, f"{card['id']}.jpg")
    if 'video' in src:
        path = os.path.join(SHORTS, 'videos', f"{src['video']}.mp4")
        fw, fh = probe(path)
        to_jpg(['-ss', str(src['t']), '-i', path], fw, fh, src, out)
    else:
        png = os.path.join(tmp, f"{card['id']}.png")
        fw, fh = crew_frame(float(src['crew']), png)
        to_jpg(['-i', png], fw, fh, src, out)
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    cards = json.load(open(LIST))
    if args:
        cards = [c for c in cards if c['id'] in args]
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for c in cards:
            render(c, tmp)
            print(c['id'], c['name'])
    if '--sheet' in sys.argv:
        sheet = os.path.join(HERE, '.cards-sheet.jpg')
        with tempfile.TemporaryDirectory() as tmp:
            for i, c in enumerate(json.load(open(LIST))):
                subprocess.check_call(['ffmpeg', '-loglevel', 'error', '-y', '-i', os.path.join(OUT, f"{c['id']}.jpg"),
                                       '-vf', 'scale=160:224,format=rgb24', os.path.join(tmp, f'{i:03d}.png')])
            subprocess.check_call(['ffmpeg', '-loglevel', 'error', '-y', '-i', os.path.join(tmp, '%03d.png'),
                                   '-vf', 'tile=10x5', '-frames:v', '1', sheet])
        print('sheet:', sheet)


if __name__ == '__main__':
    main()
