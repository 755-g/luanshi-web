"""Pack the 24 generated strategist poses, keeping a transparent gutter per cel."""

from pathlib import Path
from runpy import run_path
import json
import sys

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ISOLATE = run_path(str(ROOT / "tools/pack-frontier-camp-walls.py"))["isolate"]
SIZE = 288
GUTTER = 24
MARGIN = SIZE - 2 * GUTTER
SUPPORT = ["right", "right", "right", "right", "left", "left",
           "left", "left", "left", "right", "right", "right"]


def crop_pose(pose):
    alpha = pose.getchannel("A").point(lambda value: min(255, max(0, round((value - 58) * 255 / 171))))
    pose.putalpha(alpha)
    return ISOLATE(pose)


def pack(source):
    atlas = Image.new("RGBA", (6 * SIZE, 4 * SIZE))
    frames = []
    for index in range(24):
        col, row = index % 6, index // 6
        pose = crop_pose(source.crop((col * 256, row * 256, (col + 1) * 256, (row + 1) * 256)))
        # The cap tracks the torso axis even when the fan reaches away from the body.
        crown = pose.getchannel("A").crop((0, 0, pose.width, 24)).point(lambda a: 255 if a >= 130 else 0).getbbox()
        axis = (crown[0] + crown[2]) // 2
        dx = MARGIN // 2 - axis
        dy = MARGIN - 3 - pose.height
        assert 0 <= dx <= MARGIN - pose.width and dy >= 0, (index, pose.size, dx, dy)
        left, top = col * SIZE + GUTTER, row * SIZE + GUTTER
        atlas.paste(pose, (left + dx, top + dy))
        frame = {"rect": [left, top, MARGIN, MARGIN], "origin": [MARGIN // 2, MARGIN - 3],
                 "crown": [axis + dx, dy + crown[1]]}
        if 8 <= index < 20:
            frame["support"] = SUPPORT[index - 8]
        frames.append(frame)
    return atlas, frames


if __name__ == "__main__":
    source = Image.open(sys.argv[1]).convert("RGBA")
    if source.size != (1536, 1024):
        raise SystemExit("Expected a 1536 × 1024 sheet containing 6 × 4 poses")
    atlas, frames = pack(source)
    atlas.save(ROOT / "art/frontier-strategist.webp", lossless=True)
    script = ROOT / "skirmish-frontier-strategist.js"
    start = "    // BEGIN STRATEGIST FRAMES\n"
    end = "    // END STRATEGIST FRAMES"
    before, remaining = script.read_text(encoding="utf-8").split(start)
    _, after = remaining.split(end)
    rows = "".join(f"    {json.dumps(frame)},\n" for frame in frames)
    script.write_text(before + start + rows + end + after, encoding="utf-8", newline="\n")
