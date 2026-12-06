"""Pack the generated orthographic gates into a single transparent atlas."""

from pathlib import Path
from runpy import run_path
import sys

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parent
isolate = run_path(str(ROOT / "pack-frontier-camp-walls.py"))["isolate"]


def fit(sprite, width, height):
    sprite = ImageOps.contain(isolate(sprite), (width, height), Image.Resampling.LANCZOS)
    frame = Image.new("RGBA", (width, height))
    frame.paste(sprite, ((width - sprite.width) // 2, height - sprite.height))
    return frame


def pack(source, base):
    atlas = Image.new("RGBA", (1248, 1232))

    def put(name, sprite, x, y):
        atlas.paste(sprite, (x, y))
        print(name, [x, y, *sprite.size])

    for index, (theme, top, bottom, width) in enumerate((
        ("wood", 0, 361, 310), ("red", 361, 721, 320), ("iron", 721, 1086, 314),
    )):
        for name, left, right, y in (("closed", 0, 543, 8), ("open", 543, 1086, 424)):
            put(f"{theme}.{name}", fit(source.crop((left, top, right, bottom)), width, 360), 8 + index * 411, y)

    for name, x, y, width, height in (
        ("vertical.closed", 8, 840, 228, 192),
        ("vertical.breached", 256, 840, 732, 125),
        ("horizontal.breached", 1024, 840, 211, 361),
    ):
        put(name, base.crop((x, y, x + width, y + height)), x, y)
    put("horizontal.closed", fit(source.crop((0, 1086, 543, source.height)), 180, 240), 496, 976)
    return atlas


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        raise SystemExit("Usage: pack-frontier-camp-gates.py GATE_SHEET [BASE_ATLAS]")
    output = ROOT.parent / "art" / "frontier-camp-gates-atlas.png"
    image = Image.open(sys.argv[1]).convert("RGBA")
    if image.size != (1086, 1448):
        raise SystemExit("Expected the 1086 × 1448 generated gate sheet")
    base = Image.open(sys.argv[2] if len(sys.argv) == 3 else output).convert("RGBA")
    pack(image, base).save(output, optimize=True)
