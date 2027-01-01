"""Packs the rendered images into an atlas (sprites.webp plus sprites.json) and the mothership into ground.webp."""
import json
from pathlib import Path
from PIL import Image, ImageEnhance

OUT, WEB = Path(__file__).parent / "out", Path(__file__).parent.parent / "web"
atlas, x, y, row, where = Image.new("RGBA", (1000, 1200)), 0, 0, 0, {}
for p in sorted((p for p in OUT.glob("*.png") if p.stem != "ground"), key=lambda p: -Image.open(p).height):
    im = Image.open(p)
    if x + im.width > atlas.width:
        x, y, row = 0, y + row, 0
    atlas.paste(im, (x, y))
    where[p.stem] = [x, y, im.width, im.height]
    x, row = x + im.width, max(row, im.height)
atlas.crop((0, 0, atlas.width, y + row)).save(WEB / "sprites.webp", quality=88, method=6)
g = Image.open(OUT / "ground.png")
rgb = ImageEnhance.Color(ImageEnhance.Brightness(g.convert("RGB")).enhance(0.5)).enhance(0.8)
rgb.putalpha(g.getchannel("A"))
rgb.save(WEB / "ground.webp", quality=72, method=6)
(WEB / "sprites.json").write_text(json.dumps(where), encoding="utf-8")
print({p.name: p.stat().st_size for p in WEB.glob("*.webp")}, y + row)
