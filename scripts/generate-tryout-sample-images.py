"""Draw small, original diagrams for the editable example tryout."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import math

OUT = Path(__file__).resolve().parents[1] / "public" / "tryout-sample"
OUT.mkdir(parents=True, exist_ok=True)
BLUE = "#3d63df"
INK = "#233451"
PALE = "#f2f6ff"


def canvas():
    image = Image.new("RGB", (640, 360), "white")
    return image, ImageDraw.Draw(image)


def font(size=20):
    for name in ("arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def label(draw, xy, value, size=20, fill=INK, anchor=None):
    draw.text(xy, value, font=font(size), fill=fill, anchor=anchor)


image, d = canvas()
d.polygon([(320, 54), (425, 116), (320, 175), (215, 116)], fill="#eaf0ff", outline=INK, width=3)
d.polygon([(215, 116), (320, 175), (320, 300), (215, 240)], fill="#fffaf0", outline=INK, width=3)
d.polygon([(320, 175), (425, 116), (425, 240), (320, 300)], fill="#dce8ff", outline=INK, width=3)
for x, y in [(292, 92), (347, 92), (292, 133), (347, 133)]:
    d.ellipse((x-7, y-7, x+7, y+7), fill=INK)
for x, y in [(250, 170), (283, 190)]:
    d.ellipse((x-7, y-7, x+7, y+7), fill=INK)
for x, y in [(352, 196), (390, 176), (390, 230)]:
    d.ellipse((x-7, y-7, x+7, y+7), fill=INK)
image.save(OUT / "dadu.png", optimize=True)

image, d = canvas()
box = (220, 44, 420, 244)
for n in range(6):
    d.pieslice(box, n*60-90, (n+1)*60-90, fill="#a56942" if n < 3 else "#ffcb50", outline="white", width=3)
d.ellipse(box, outline=INK, width=4)
label(d, (320, 295), "6 potong sama besar", 23, anchor="mm")
image.save(OUT / "kue.png", optimize=True)

image, d = canvas()
values = [18, 14, 20, 16, 22]
names = ["Jan", "Feb", "Mar", "Apr", "Mei"]
d.line((80, 280, 580, 280), fill=INK, width=2)
for n in (0, 10, 20):
    y = 280 - n*9
    d.line((80, y, 580, y), fill="#d8e2f3", width=1)
    label(d, (67, y), str(n), 17, anchor="rm")
for i, (name, value) in enumerate(zip(names, values)):
    x = 110+i*95
    d.rectangle((x, 280-value*9, x+53, 280), fill="#70a7ff", outline=BLUE, width=2)
    label(d, (x+27, 272-value*9), str(value), 20, anchor="mm")
    label(d, (x+27, 309), name, 18, anchor="mm")
label(d, (320, 24), "Pemakaian air (m3)", 23, anchor="mm")
image.save(OUT / "air.png", optimize=True)

image, d = canvas()
d.rectangle((210, 66, 430, 286), fill="#fff4bd", outline=INK, width=4)
label(d, (320, 48), "90 cm", 23, anchor="mm")
label(d, (452, 176), "90 cm", 23, anchor="lm")
image.save(OUT / "taplak.png", optimize=True)

image, d = canvas()
names = ["Pepes", "Sate", "Tahu", "Tempe", "Telur"]
protein = [19, 23, 9, 16, 13]
fat = [7, 13, 5, 11, 10]
d.line((65, 275, 605, 275), fill=INK, width=2)
for i, name in enumerate(names):
    x = 82+i*106
    for offset, value, color in ((0, fat[i], "#28bd83"), (31, protein[i], "#3396e8")):
        d.rectangle((x+offset, 275-value*7, x+offset+27, 275), fill=color)
        label(d, (x+offset+14, 263-value*7), str(value), 16, anchor="mm")
    label(d, (x+29, 296), name, 17, anchor="mm")
label(d, (320, 23), "Kandungan per 100 g (gram)", 22, anchor="mm")
d.rectangle((198, 326, 214, 342), fill="#28bd83")
label(d, (220, 334), "Lemak", 15, anchor="lm")
d.rectangle((330, 326, 346, 342), fill="#3396e8")
label(d, (352, 334), "Protein", 15, anchor="lm")
image.save(OUT / "gizi.png", optimize=True)
