"""Pack registered full-body cels and their matching cloth masks with Pillow.

Generate the complete high-rate action as one painted grid from the outset.
If a cel needs a repaint, replace its entire action grid. Never interleave
originals and follow-up generations. Crossbow preparation and its walk cycle
can be painted as two complete grids under the same lighting.

Run with --sources pointing to a JSON object that maps the source names in
tactician-frames.json to painted PNG paths. Paths can be relative to that map.
The idle plate supplies the luminance and teal white balance for the other
actions. Apply calibration before deriving the faction masks.
"""

import argparse
import json
from pathlib import Path
from statistics import median

from PIL import Image, ImageChops, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parents[1]
REGISTRATION = Path(__file__).with_name("tactician-frames.json")
PIXELS_PER_UNIT = 2.4
PADDING = 24
SHEET_WIDTH = 2048
RESAMPLE = Image.Resampling.LANCZOS
BEGIN = "  // BEGIN PACKED CEL COORDINATES"
END = "  // END PACKED CEL COORDINATES"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def open_source(path):
    image = Image.open(path).convert("RGBA")
    # Preserve the painted contour and discard near-transparent generation residue.
    alpha = image.getchannel("A").point(lambda a: round(255 * max(0, min(1, (a - 33) / 199))))
    image.putalpha(alpha)
    return image


def read_cell(source, group, index):
    columns, rows = group["grid"]
    x_table = group.get("xCuts") or [round(source.width * c / columns) for c in range(columns + 1)]
    y_table = group.get("yCuts") or [round(source.height * r / rows) for r in range(rows + 1)]
    if not 0 <= index < columns * rows:
        raise ValueError(f"Cell {index} outside the {columns}x{rows} source")
    row, column = divmod(index, columns)
    return (x_table[column], y_table[row], x_table[column + 1], y_table[row + 1])


def cloth_mask(sprite, threshold=4, ramp=12):
    red, green, blue, alpha = sprite.split()
    # Only the cape trim, waist sash and flag cloth are painted in gray-plum.
    plum = ImageChops.darker(ImageChops.subtract(red, green), ImageChops.subtract(blue, green))
    strength = plum.point(lambda value: round(255 * max(0, min(1, (value - threshold) / ramp))))
    gray = ImageOps.grayscale(sprite.convert("RGB"))
    neutral = Image.composite(Image.merge("RGB", (gray, gray, gray)), sprite.convert("RGB"), strength)
    neutral.putalpha(alpha)
    coverage = ImageChops.multiply(strength, alpha)
    shade = gray.point(lambda value: min(255, round(value * 1.08 + 70)))
    shade = ImageChops.multiply(shade, coverage.point(lambda value: 255 if value else 0))
    mask = Image.merge("RGBA", (shade, shade, shade, coverage))
    return neutral, mask


def pack_cel(name, source, cell, entry):
    left, top, right, bottom = cell
    if not (0 <= left < right <= source.width and 0 <= top < bottom <= source.height):
        raise ValueError(f"{name}: crop {cell} lies outside {source.size}")
    sprite = source.crop(cell)
    if "isolate" in entry:
        sx, sy = entry["isolate"]
        alpha = sprite.getchannel("A")
        component = alpha.point(lambda value: 255 if value else 0)
        seed = (sx - left, sy - top)
        if component.getpixel(seed) != 255:
            raise ValueError(f"{name}: isolation point misses the painted cel")
        ImageDraw.floodfill(component, seed, 127)
        sprite.putalpha(ImageChops.multiply(alpha, component.point(lambda value: 255 if value == 127 else 0)))
    bounds = sprite.getchannel("A").getbbox()
    if not bounds:
        raise ValueError(f"{name} is empty in {cell}")
    sprite = sprite.crop(bounds)
    start_x, start_y = cell[0] + bounds[0], cell[1] + bounds[1]
    pin_x, pin_y = entry["pin"]
    source_height = pin_y - entry["crown"]
    if source_height <= 0:
        raise ValueError(f"{name} needs a positive crown-to-anchor span")
    scale = PIXELS_PER_UNIT * entry.get("height", 110) / source_height
    width, height = round(sprite.width * scale), round(sprite.height * scale)
    sprite = sprite.resize((width, height), RESAMPLE)
    alpha = sprite.getchannel("A").point(lambda a: a if a > 16 else 0)
    sprite.putalpha(alpha)
    rgba = Image.new("RGBA", sprite.size)
    rgba.paste(sprite, mask=alpha.point(lambda a: 255 if a else 0))
    def local(pt):
        return [round((pt[0] - start_x) * scale) + PADDING, round((pt[1] - start_y) * scale) + PADDING]

    anchors = {"origin": local((pin_x, pin_y))}
    for key in ("grip", "tip", "muzzle", "rein", "support"):
        if key in entry:
            anchors[key] = local(entry[key])
    if "stepX" in entry:
        # Quantize the step offset once relative to the packed support boot.
        anchors["origin"][0] = anchors["support"][0] - round(entry["stepX"] * PIXELS_PER_UNIT)
    for key, (x, y) in anchors.items():
        if not (0 <= x < width + 2 * PADDING and 0 <= y < height + 2 * PADDING):
            raise ValueError(f"{name}.{key} outside cropped cel")
    if "bodyX" in entry:
        # Store the body alignment independently of the quantized support boot.
        body_x = anchors["support"][0] + round((entry["bodyX"] - entry["support"][0]) * scale)
        if not 0 <= body_x < width + 2 * PADDING:
            raise ValueError(f"{name}.bodyX outside cropped cel")
        anchors["bodyX"] = body_x
    anchors["crown"] = local((pin_x, entry["crown"]))[1]
    return rgba, anchors


def luma(red, green, blue):
    return (299 * red + 587 * green + 114 * blue + 500) // 1000


def plum_chroma(red, green, blue):
    return min(red - green, blue - green)


def cloth_strength(chroma, threshold, ramp):
    return max(0, min(1, (chroma - threshold) / ramp))


def rgba_pixels(sprite):
    pixels = memoryview(sprite.tobytes())
    return zip(pixels[0::4], pixels[1::4], pixels[2::4], pixels[3::4])


def paint_stats(sprite, cloth):
    body = [0] * 256
    mass = light = dyed_mass = dyed_light = 0
    teal_mass = red_green = blue_green = 0
    for red, green, blue, alpha in rgba_pixels(sprite):
        if not alpha:
            continue
        y = luma(red, green, blue)
        mass += alpha
        light += y * alpha
        dye = cloth_strength(plum_chroma(red, green, blue), *cloth)
        dyed_mass += dye * alpha
        dyed_light += y * dye * alpha
        body[y] += round((1 - dye) * alpha)
        if 32 <= y <= 140 and red + 3 < min(green, blue):
            teal_mass += alpha
            red_green += (red - green) * alpha
            blue_green += (blue - green) * alpha
    return {
        "body": body,
        "mean": light / mass,
        "cloth": dyed_light / dyed_mass if dyed_mass else None,
        "cloth_weight": dyed_mass / mass,
        "teal": (red_green / teal_mass, blue_green / teal_mass) if teal_mass else None,
    }


def plate_balance(stats):
    half = sum(sum(stat["body"]) for stat in stats) / 2
    running = 0
    for y, bin_counts in enumerate(zip(*(stat["body"] for stat in stats))):
        running += sum(bin_counts)
        if running >= half:
            break
    cloth = [stat["cloth"] for stat in stats if stat["cloth"] is not None]
    colors = [stat["teal"] for stat in stats if stat["teal"] is not None]
    return {
        "body": y,
        "mean": median(stat["mean"] for stat in stats),
        "cloth": median(cloth) if cloth else None,
        "teal": tuple(median(channel) for channel in zip(*colors)),
    }


def limited_gain(reference, measured, limit):
    return max(1 - limit, min(1 + limit, reference / max(1, measured)))


def relight(sprite, gain, balance=(0, 0), cloth=(4, 12), cloth_gain=None):
    # Lift/multiply luminance with a highlight shoulder. One common offset
    # preserves the channel distances on the plum material and keeps its mask.
    def transfer(factor):
        return [round(y * (factor - 1) * min(1, (255 - y) / 92)) for y in range(256)]

    body_curve = transfer(gain)
    cloth_curve = transfer(cloth_gain) if cloth_gain is not None else body_curve
    red_green, blue_green = balance
    green_bias = -.299 * red_green - .114 * blue_green
    correction = (red_green + green_bias, green_bias, blue_green + green_bias)
    out = bytearray()
    for red, green, blue, alpha in rgba_pixels(sprite):
        if not alpha:
            out.extend((0, 0, 0, 0))
            continue
        dye = cloth_strength(plum_chroma(red, green, blue), *cloth)
        y = luma(red, green, blue)
        offset = round(body_curve[y] * (1 - dye) + cloth_curve[y] * dye)
        # Restrict the white balance to the teal cloth. Neutral steel, skin,
        # gold trim and the isolated plum dye colors keep their original chroma.
        if min(green, blue) > red + 3 and correction != (0, 0, 0):
            teal = min(1, (min(green, blue) - red - 3) / 12)
            red, green, blue = (max(0, min(255, round(channel + teal * bias)))
                                for channel, bias in zip((red, green, blue), correction))
        offset = max(-min(red, green, blue), min(255 - max(red, green, blue), offset))
        out.extend((red + offset, green + offset, blue + offset, alpha))
    return Image.frombytes("RGBA", sprite.size, bytes(out))


def calibrate(plates, reference):
    calibrated = {}
    for name, (entries, cloth) in plates.items():
        raw = [paint_stats(sprite, cloth) for _, sprite, _ in entries]
        standard = plate_balance(raw)
        gain = limited_gain(reference["body"], standard["body"], .25)
        white = tuple(max(-8, min(8, target - source)) for target, source in zip(reference["teal"], standard["teal"]))
        aligned = [relight(sprite, gain, white, cloth) for _, sprite, _ in entries]
        observed = [paint_stats(sprite, cloth) for sprite in aligned]
        # Bounded residual exposure correction across the single painted grid.
        # Take the foreground mean after the plate match so a cape turnover or
        # a different proportion of blade does not flash at the frame boundary.
        plate_mean = median(stat["mean"] for stat in observed)
        target = max(reference["mean"] * .98, min(reference["mean"] * 1.02, plate_mean))
        for (key, _, anchors), sprite, stat in zip(entries, aligned, observed):
            if stat["cloth"] is None:
                raise ValueError(f"{key} has no faction cloth on {name}")
            cloth_gain = limited_gain(reference["cloth"], stat["cloth"], .2)
            # The flag can occupy much of a cel. Account for the change in
            # its lightness independently of the hero's exposure.
            cloth_light = stat["cloth"] * stat["cloth_weight"]
            residual = limited_gain(target - cloth_light * cloth_gain, stat["mean"] - cloth_light, .18)
            art, mask = cloth_mask(relight(sprite, residual, cloth=cloth, cloth_gain=cloth_gain), *cloth)
            calibrated[key] = (art, mask, anchors)
        print(f"{name}: plate gain {gain:.3f}, teal balance ({white[0]:+.2f}, {white[1]:+.2f}), target Y {target:.1f}")
    return calibrated


def validate_plates(registration, paths):
    used = {}
    for groups in registration["sheets"].values():
        for name, frames in groups.items():
            tracks = (frames[:6], frames[6:]) if name == "crossbow" else (frames,)
            for track in tracks:
                sources = {entry["source"] for entry in track}
                if len(sources) != 1:
                    raise ValueError(f"{name}: each complete action or crossbow track requires a single source grid")
                source = sources.pop()
                file = paths[source].resolve()
                if file in used and used[file] != name:
                    raise ValueError(f"{name} and {used[file]} share a source grid")
                used[file] = name
                if len({frame["cell"] for frame in track}) != len(track):
                    raise ValueError(f"{name}: a source grid cell is used more than once")
            if len({(entry["source"], entry["cell"]) for entry in frames}) != len(frames):
                raise ValueError(f"{name}: the source grid does not supply one distinct cell per frame")


def build_sheet(cels, sheet, stem, target):
    rows = []
    layout = {}
    placements = []
    for key, (image, mask, anchors) in sorted(cels.items(), key=lambda cel: -cel[1][0].height):
        w, h = image.width + 2 * PADDING, image.height + 2 * PADDING
        if w > SHEET_WIDTH:
            raise ValueError(f"{key} is wider than the atlas")
        row = next((row for row in rows if row["x"] + w <= SHEET_WIDTH), None)
        if row is None:
            y = rows[-1]["y"] + rows[-1]["height"] if rows else 0
            row = {"x": 0, "y": y, "height": h}
            rows.append(row)
        x, y = row["x"], row["y"]
        placements.append((image, mask, (x + PADDING, y + PADDING)))
        layout[key] = {"sheet": sheet, "crop": [x, y, w, h], **anchors}
        row["x"] += w
    size = (max(row["x"] for row in rows), rows[-1]["y"] + rows[-1]["height"])
    art = Image.new("RGBA", size)
    mask_sheet = Image.new("RGBA", size)
    for sprite, mask, offset in placements:
        art.paste(sprite, offset)
        mask_sheet.paste(mask, offset)
    art.save(target / f"tactician-{stem}.webp", lossless=True, method=6)
    mask_sheet.save(target / f"tactician-{stem}-mask.png", optimize=True)
    print(f"{stem}: {size[0]}x{size[1]} with {len(cels)} cels")
    return layout


def write_manifest(path, stems, sequences):
    def js(value):
        return json.dumps(value, separators=(", ", ": "))

    out = [
        BEGIN,
        "  // The origin is [footX, footY] on the ground and [seatX, seatY] on horseback.",
        "  const sheets = " + js(stems) + ";",
        f"  const pixelsPerUnit = {PIXELS_PER_UNIT};",
        f"  const gutter = {PADDING};",
        "  const cels = {",
    ]
    for name, frames in sequences.items():
        out.append(f"    {name}: [")
        out.extend(f"      {js(frame)}," for frame in frames)
        out.append("    ],")
    out.extend(["  };", END])
    script = path.read_text(encoding="utf-8")
    left, _, rest = script.partition(BEGIN)
    _, right_marker, right = rest.partition(END)
    if not right_marker:
        raise ValueError(f"Packed cel markers are missing in {path}")
    path.write_text(left + "\n".join(out) + right, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--registration", type=Path, default=REGISTRATION)
    parser.add_argument("--output", type=Path, default=ROOT / "art")
    parser.add_argument("--script", type=Path, default=ROOT / "skirmish-tactician.js")
    args = parser.parse_args()
    paths = {name: args.sources.parent / source for name, source in read_json(args.sources).items()}
    registration = read_json(args.registration)
    validate_plates(registration, paths)
    args.output.mkdir(parents=True, exist_ok=True)
    sources = registration["sources"]
    images = {name: open_source(paths[name]) for name in sources}
    stems, sequences = [], {}
    plates = {name: ([], sources[name].get("cloth", (4, 12))) for name in sources}
    for stem, groups in registration["sheets"].items():
        for name, frames in groups.items():
            for i, entry in enumerate(frames):
                source_name = entry["source"]
                source = images[source_name]
                identifier = (name, i)
                cell = tuple(entry["bounds"]) if "bounds" in entry else read_cell(source, sources[source_name], entry["cell"])
                sprite, anchors = pack_cel(f"{name}.{i}", source, cell, entry)
                plates[source_name][0].append((identifier, sprite, anchors))
    idle_source, = {entry["source"] for groups in registration["sheets"].values() for entry in groups.get("idle", [])}
    idle_entries, idle_cloth = plates[idle_source]
    idle_stats = plate_balance([paint_stats(sprite, idle_cloth) for _, sprite, _ in idle_entries])
    if idle_stats["cloth"] is None or not idle_stats["teal"]:
        raise ValueError("The idle reference requires both teal and plum cloth")
    calibrated = calibrate(plates, idle_stats)
    for sheet, (stem, groups) in enumerate(registration["sheets"].items()):
        packed = {(name, i): calibrated[name, i] for name, frames in groups.items() for i in range(len(frames))}
        layout = build_sheet(packed, sheet, stem, args.output)
        for name, frames in groups.items():
            sequences[name] = [layout[(name, i)] for i in range(len(frames))]
        stems.append(stem)
    write_manifest(args.script, stems, sequences)


if __name__ == "__main__":
    main()
