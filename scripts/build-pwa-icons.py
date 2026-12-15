from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path("app/src/main/assets")

def make_icon(size: int, filename: str) -> None:
    img = Image.new("RGBA", (size, size), (83, 55, 34, 255))
    draw = ImageDraw.Draw(img)
    pad = max(4, size // 16)
    border = max(3, size // 24)
    draw.rectangle(
        [pad, pad, size - pad - 1, size - pad - 1],
        fill=(108, 73, 46, 255),
        outline=(232, 193, 112, 255),
        width=border,
    )
    cx, cy = size // 2, size // 2
    s = size // 8
    roof = [(cx, cy - 2 * s), (cx - 2 * s, cy), (cx + 2 * s, cy)]
    draw.polygon(roof, fill=(214, 96, 77, 255))
    draw.rectangle(
        [cx - int(1.5 * s), cy, cx + int(1.5 * s), cy + 2 * s],
        fill=(245, 233, 204, 255),
    )
    draw.rectangle(
        [cx - s // 2, cy + s // 2, cx + s // 2, cy + 2 * s],
        fill=(120, 78, 48, 255),
    )
    img.save(OUT_DIR / filename, "PNG")

def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    make_icon(180, "apple-touch-icon.png")
    make_icon(192, "icon-192.png")
    make_icon(512, "icon-512.png")

if __name__ == "__main__":
    main()
