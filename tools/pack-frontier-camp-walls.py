"""Pack the single generated Yanhuiguan wall sheet into transparent game cels."""

from pathlib import Path
import sys

from PIL import Image, ImageChops, ImageFilter


def isolate(sprite):
    """Keep the main silhouette and its antialiased edge, clearing detached matte noise."""
    alpha = sprite.getchannel("A")
    width, height = alpha.size
    solid = bytearray(alpha.point(lambda value: 1 if value >= 70 else 0).tobytes())
    largest = []
    for start, opaque in enumerate(solid):
        if not opaque:
            continue
        part = [start]
        solid[start] = 0
        for index in part:
            x, y = index % width, index // width
            for adjacent in (index - 1 if x else -1, index + 1 if x + 1 < width else -1,
                             index - width if y else -1, index + width if y + 1 < height else -1):
                if adjacent >= 0 and solid[adjacent]:
                    solid[adjacent] = 0
                    part.append(adjacent)
        if len(part) > len(largest):
            largest = part
    mask = bytearray(width * height)
    for index in largest:
        mask[index] = 255
    edge = Image.frombytes("L", alpha.size, bytes(mask)).filter(ImageFilter.MaxFilter(3))
    sprite.putalpha(ImageChops.multiply(alpha, edge))
    return sprite.crop(sprite.getchannel("A").getbbox())


def pack(source):
    atlas = Image.new("RGBA", (1120, 1320))
    for row, (theme, top, bottom) in enumerate((("wood", 0, 431), ("red", 431, 862), ("iron", 862, 1254))):
        frames = {}
        for name, left, right, offset in (("horizontal", 0, 590, 8), ("vertical", 590, 861, 576),
                                          ("bastion", 861, 1254, 784)):
            sprite = isolate(source.crop((left, top, right, bottom)))
            y = 8 + row * 440
            atlas.paste(sprite, (offset, y))
            frames[name] = [offset, y, *sprite.size]
        print(theme, frames)
    return atlas


if __name__ == "__main__":
    image = Image.open(sys.argv[1]).convert("RGBA")
    if image.size != (1254, 1254):
        raise SystemExit("Expected the 1254 × 1254 generated fortification sheet")
    output = Path(__file__).resolve().parents[1] / "art" / "frontier-camp-walls-atlas.png"
    pack(image).save(output, optimize=True)
