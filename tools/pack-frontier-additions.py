"""Pack the complete frontier subject plates into game-ready atlases.

Paint each action as one complete high-frame-rate transparent grid in a
single generation. Repaint the entire grid when replacing any cel.
Calibrate every plate to its actor's idle/move exposure and white balance,
then extract gray-plum faction cloth. Neutral terrain and beasts use no mask.

Pass --sources a JSON map of source names to PNG paths (relative to the map).
Pillow is required. The output JavaScript is a dependency-free browser module.
"""

import argparse
import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from statistics import median

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
REGISTRATION = Path(__file__).with_name("frontier-additions-frames.json")
SIDE_LIMIT = 2048
START = "  // BEGIN PACKED FRONTIER ASSETS"
END = "  // END PACKED FRONTIER ASSETS"

# Reuse the tactician's alpha preparation, hue rule and bounded luminance gain.
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("tactician_packer", Path(__file__).with_name("pack-tactician-atlases.py"))
paint = importlib.util.module_from_spec(spec)
spec.loader.exec_module(paint)


def split_grid(image, grid):
    """Find the clear gutters nearest the nominal division of this one plate."""
    def separators(layer, cells, columns):
        if columns:
            layer = layer.transpose(Image.Transpose.TRANSPOSE)
        extent = layer.height
        profile = layer.resize((1, extent), Image.Resampling.BOX).tobytes()
        span = extent / cells
        cuts = [0]
        for index in range(1, cells):
            mark = round(index * span)
            margin = round(span * .18)
            candidates = range(mark - margin, mark + margin + 1)
            chosen = min(candidates, key=lambda pos: (sum(profile[pos-2:pos+3]), abs(pos-mark)))
            cuts.append(chosen)
        return [*cuts, extent]

    cols, rows = grid
    alpha = image.getchannel("A").point(lambda value: 255 if value >= 110 else 0)
    y_cuts = separators(alpha, rows, False)
    cells = []
    for top, bottom in zip(y_cuts, y_cuts[1:]):
        x_cuts = separators(alpha.crop((0, top, alpha.width, bottom)), cols, True)
        cells.extend((left, top, right, bottom) for left, right in zip(x_cuts, x_cuts[1:]))
    return cells


def clean_cel(plate, box, label, detached):
    if not (0 <= box[0] < box[2] <= plate.width and 0 <= box[1] < box[3] <= plate.height):
        raise ValueError(f"{label}: invalid source crop {box}")
    sprite = plate.crop(box)
    alpha = sprite.getchannel("A")
    width, height = sprite.size
    border = ((0, 0, 1, height), (0, 0, width, 1), (width - 1, 0, width, height), (0, height - 1, width, height))
    core = alpha.point(lambda value: 255 if value >= 110 else 0)
    if not core.getbbox():
        raise ValueError(f"{label}: empty source cel")
    if not detached:
        # Select the solid subject nearest the centre, omitting isolated flecks.
        for strength in (11, 5, 3):
            solid = core.filter(ImageFilter.MinFilter(strength))
            if solid.getbbox():
                break
        bounds = solid.getbbox()
        if bounds is None:
            raise ValueError(f"{label}: no connected subject")
        mid_x = (bounds[0] + bounds[2]) / 2
        mid_y = (bounds[1] + bounds[3]) / 2
        pixels = solid.load()
        seed = min(((x, y) for y in range(bounds[1], bounds[3]) for x in range(bounds[0], bounds[2]) if pixels[x, y]),
                   key=lambda point: (point[0] - mid_x) ** 2 + (point[1] - mid_y) ** 2)
        outline = alpha.point(lambda value: 255 if value > 0 else 0)
        ImageDraw.floodfill(outline, seed, 127)
        alpha = alpha.copy()
        alpha.paste(0, mask=outline.point(lambda value: 0 if value == 127 else 255))
    if any(sum(alpha.crop(edge).histogram()[180:]) > 3 for edge in border):
        raise ValueError(f"{label}: opaque artwork reaches its source cell edge")
    bounds = alpha.getbbox()
    if not bounds or bounds[2] - bounds[0] < 15 or bounds[3] - bounds[1] < 15:
        raise ValueError(f"{label}: subject was cropped away")
    sprite.putalpha(alpha)
    return sprite.crop(bounds)


def clean_edges(sprite):
    # Remove only pale sub-opaque residue and the fully invisible RGB samples.
    pixels = bytearray(sprite.tobytes())
    for i in range(0, len(pixels), 4):
        red, green, blue, alpha = pixels[i:i+4]
        if alpha <= 16 or (alpha < 96 and min(red, green, blue) >= 244):
            pixels[i:i+4] = (0, 0, 0, 0)
    return Image.frombytes("RGBA", sprite.size, bytes(pixels))


def painted_core(sprite):
    mask = sprite.getchannel("A").point(lambda value: 255 if value >= 130 else 0)
    if not mask.getbbox():
        raise ValueError("No opaque sprite pixels after resizing")
    return mask, mask.getbbox()


def registration_point(sprite, contact, gutter):
    mask, (left, top, right, bottom) = painted_core(sprite)
    if contact == "centre":
        return [round((left + right - 1) / 2) + gutter, round((top + bottom - 1) / 2) + gutter]
    if contact in ("wheel", "footprint"):
        heel = mask.crop((0, max(0, bottom - max(6, sprite.height // 15)), mask.width, bottom))
        a, _, b, _ = heel.getbbox()
        centre = (a + b - 1) / 2
    else:
        span = bottom - top
        middle = mask.crop((0, top + int(span * .28), mask.width, top + int(span * .62) + 1))
        coverage = middle.resize((mask.width, 1), Image.Resampling.BOX)
        weights = coverage.tobytes()
        centre = sum(x * weight for x, weight in enumerate(weights)) / sum(weights)
    return [round(centre) + gutter, bottom - 1 + gutter]


def resize(sprite, scale):
    size = (max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale)))
    return clean_edges(sprite.resize(size, Image.Resampling.LANCZOS))


def midtone_balance(sprite, cloth):
    mass = red_green = blue_green = 0
    for red, green, blue, alpha in paint.rgba_pixels(sprite):
        y = paint.luma(red, green, blue)
        if alpha < 130 or not 32 <= y <= 160 or paint.plum_chroma(red, green, blue) > cloth[0]:
            continue
        mass += alpha
        red_green += (red - green) * alpha
        blue_green += (blue - green) * alpha
    return (red_green / mass, blue_green / mass) if mass else (0, 0)


def grade_white(sprite, shift, cloth):
    # Keep plum textiles' R-G and B-G intact through the white balance.
    rg, bg = shift
    green = -.299 * rg - .114 * bg
    out = bytearray()
    for r, g, b, a in paint.rgba_pixels(sprite):
        y = paint.luma(r, g, b)
        if a and paint.plum_chroma(r, g, b) <= cloth[0]:
            weight = min(1, y / 32, (255-y) / 95)
            dr, dg, db = [round(value * weight) for value in (green + rg, green, green + bg)]
            # Keep essentially neutral material from becoming a dye candidate.
            if paint.plum_chroma(r + dr, g + dg, b + db) <= cloth[0]:
                r, g, b = (max(0, min(255, v)) for v in (r+dr, g+dg, b+db))
        out.extend((r, g, b, a))
    return Image.frombytes("RGBA", sprite.size, bytes(out))


def profile(sprites, cloth):
    stats = paint.plate_balance([paint.paint_stats(sprite, cloth) for sprite in sprites])
    stats["balance"] = tuple(median(channel) for channel in zip(*(midtone_balance(sprite, cloth) for sprite in sprites)))
    return stats


def match_foreground(sprite, cloth, stat, reference):
    cloth_gain = None
    cloth_light = 0
    if stat["cloth"] is not None and reference["cloth"] is not None:
        cloth_gain = paint.limited_gain(reference["cloth"], stat["cloth"], .22)
        cloth_light = stat["cloth"] * stat["cloth_weight"]
    desired = reference["mean"] - cloth_light * (cloth_gain or 1)
    residual = paint.limited_gain(desired, stat["mean"] - cloth_light, .24)
    return paint.relight(sprite, residual, cloth=cloth, cloth_gain=cloth_gain)


def calibrate(sprites, cloth, reference):
    observed = profile(sprites, cloth)
    gain = paint.limited_gain(reference["body"], observed["body"], .26)
    balance = tuple(max(-6, min(6, target - actual)) for target, actual in zip(reference["balance"], observed["balance"]))
    results = []
    for sprite in sprites:
        aligned = paint.relight(grade_white(sprite, balance, cloth), gain, cloth=cloth)
        stat = paint.paint_stats(aligned, cloth)
        balanced = match_foreground(aligned, cloth, stat, reference)
        if stat["cloth"] is not None and reference["cloth"] is not None:
            # Check the actual dye-weighted light after the first bounded
            # correction. Exposed wraps can be much darker when a pose hides
            # much of the cape. Correct that remaining dark jump before masking.
            checked = paint.paint_stats(balanced, cloth)
            if abs(checked["cloth"] - reference["cloth"]) > 7:
                balanced = match_foreground(balanced, cloth, checked, reference)
        results.append(clean_edges(balanced))
    return results, gain


def atlas_page(entries, group, page, gutter, output, manifest):
    layout = []
    rows = []
    for key, index, image, mask, origin in entries:
        w, h = image.width + gutter * 2, image.height + gutter * 2
        if max(w, h) > SIDE_LIMIT:
            raise ValueError(f"{key}.{index}: larger than {SIDE_LIMIT}px")
        row = next((item for item in rows if item["h"] >= h and item["x"] + w <= SIDE_LIMIT), None)
        if row is None:
            y = sum(item["h"] for item in rows)
            if y + h > SIDE_LIMIT:
                break
            row = {"x": 0, "y": y, "h": h}
            rows.append(row)
        layout.append((key, index, image, mask, origin, (row["x"], row["y"], w, h)))
        row["x"] += w
    size = (max(row["x"] for row in rows), sum(row["h"] for row in rows))
    art = Image.new("RGBA", size)
    dye = Image.new("RGBA", size) if group["dye"] else None
    number = len(manifest["atlases"])
    for key, index, sprite, mask, origin, crop in layout:
        location = (crop[0] + gutter, crop[1] + gutter)
        art.paste(sprite, location)
        if dye is not None:
            dye.paste(mask, location)
        manifest["cels"][key][index] = {"atlas": number, "crop": crop, "origin": origin}
    name = group["stem"] if page == 1 else f"{group['stem']}-{page}"
    file = f"{name}.{group['ext']}"
    mask_file = f"{name}-mask.png" if dye is not None else None
    if group["ext"] == "webp":
        art.save(output / file, lossless=True, method=6)
    else:
        art.save(output / file, optimize=True)
    if dye is not None:
        dye.save(output / mask_file, optimize=True)
    manifest["atlases"].append({"file": file, "mask": mask_file, "width": size[0], "height": size[1]})
    print(f"{file}: {size[0]}x{size[1]}, {len(layout)} cels")
    return len(layout)


def write_manifest(script, manifest):
    code = script.read_text(encoding="utf-8")
    before, open_marker, tail = code.partition(START)
    _, close_marker, after = tail.partition(END)
    if not open_marker or not close_marker:
        raise ValueError(f"Packed markers missing in {script}")
    lines = [START, "  const manifest = {"]
    for key in ("pixelsPerUnit", "gutter", "atlases", "sources", "actors", "sequences", "statics"):
        if isinstance(manifest[key], dict):
            lines.append(f"    {key}: {{")
            lines.extend(f"      {json.dumps(name)}: {json.dumps(value)}," for name, value in manifest[key].items())
            lines.append("    },")
        else:
            lines.append(f"    {key}: {json.dumps(manifest[key])},")
    lines.append("    cels: {")
    for key, cels in manifest["cels"].items():
        lines.append(f"      {json.dumps(key)}: [")
        lines.extend(f"        {json.dumps(cel)}," for cel in cels)
        lines.append("      ],")
    lines.extend(["    },", "  };", END])
    script.write_text(before + "\n".join(lines) + after, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", required=True, type=Path)
    parser.add_argument("--registration", default=REGISTRATION, type=Path)
    parser.add_argument("--output", default=ROOT / "art", type=Path)
    parser.add_argument("--script", default=ROOT / "skirmish-frontier-assets.js", type=Path)
    args = parser.parse_args()
    regs = paint.read_json(args.registration)
    paths = {key: args.sources.parent / value for key, value in paint.read_json(args.sources).items()}
    gutter, ppu = regs["gutter"], regs["pixelsPerUnit"]
    groups = regs["groups"]
    manifest = {
        "pixelsPerUnit": ppu, "gutter": gutter, "atlases": [], "sources": {}, "actors": regs["actors"],
        "sequences": {}, "statics": {}, "cels": {},
    }
    entries = {key: [] for key in groups}
    sheets = {}
    used = set()

    def source(ident, config, total):
        digest = hashlib.sha256(paths[ident].read_bytes()).hexdigest()
        if digest in used:
            raise ValueError(f"{ident}: each complete track or static plate needs its own drawing")
        used.add(digest)
        plate = paint.open_source(paths[ident])
        boxes = config.get("cells") or split_grid(plate, config["grid"])
        order = config.get("order") or list(range(total))
        if len(order) != total or len(set(order)) != total or max(order) >= len(boxes) or min(order) < 0:
            raise ValueError(f"{ident}: distinct cells required for all {total} frames")
        manifest["sources"][ident] = {"sha256": digest, "grid": config["grid"], "size": plate.size}
        return [clean_cel(plate, boxes[i], f"{ident}.{i}", config.get("detached", False)) for i in order], order

    def append(key, index, sprite, group, contact, cloth):
        art, mask = paint.cloth_mask(sprite, *cloth) if groups[group]["dye"] else (sprite, None)
        if mask is not None and not mask.getchannel("A").getbbox():
            raise ValueError(f"{key}.{index}: missing gray-plum fabric")
        entries[group].append((key, index, art, mask, registration_point(art, contact, gutter)))

    for key, track in regs["sequences"].items():
        manifest["cels"][key] = [None] * track["count"]
        raw, order = source(track["source"], track, track["count"])
        living = regs["actors"][track["actor"]]
        sample = raw if key == living["base"] else raw[:track.get("sizeSamples", 1)]
        span = median(painted_core(sprite)[1][3] - painted_core(sprite)[1][1] for sprite in sample)
        factor = living["height"] * track.get("scale", 1) * ppu / span
        sprites = [resize(sprite, factor) for sprite in raw]
        cloth = track.get("cloth", [0, 5]) if groups[track["group"]]["dye"] else [255, 1]
        sheets[key] = sprites, cloth
        manifest["sequences"][key] = {name: track[name] for name in ("actor", "group", "source", "count", "fps", "loop", "contact")}
        manifest["sequences"][key]["sourceCells"] = order

    profiles = {actor: profile(*sheets[entry["base"]]) for actor, entry in regs["actors"].items()}
    for key, track in regs["sequences"].items():
        sprites, cloth = sheets[key]
        balanced, gain = calibrate(sprites, cloth, profiles[track["actor"]])
        for index, sprite in enumerate(balanced):
            append(key, index, sprite, track["group"], track["contact"], cloth)
        print(f"{key}: {len(sprites)} cels, plate luminance gain {gain:.3f}")

    for key, config in regs["plates"].items():
        items = config["items"]
        sprites, order = source(key, config, len(items))
        contact = config.get("origin", "footprint")
        for (ident, width), sprite, cell in zip(items, sprites, order):
            manifest["cels"][ident] = [None]
            manifest["statics"][ident] = {"group": config["group"], "source": key, "sourceCell": cell, "contact": contact}
            append(ident, 0, resize(sprite, width * ppu / sprite.width), config["group"], contact, config.get("cloth", [0, 5]))

    args.output.mkdir(parents=True, exist_ok=True)
    for group, cels in entries.items():
        remaining = sorted(cels, key=lambda item: -item[2].height)
        page = 1
        while remaining:
            count = atlas_page(remaining, groups[group], page, gutter, args.output, manifest)
            remaining = remaining[count:]
            page += 1
    write_manifest(args.script, manifest)


if __name__ == "__main__":
    main()
