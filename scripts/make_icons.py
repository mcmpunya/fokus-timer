from PIL import Image, ImageDraw
import os

SIZE = 1024
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

for y in range(SIZE):
    t = y / (SIZE - 1)
    r = int(232 + (255 - 232) * t)
    g = int(85 + (107 - 85) * t)
    b = int(47 + (69 - 47) * t)
    d.line([(0, y), (SIZE, y)], fill=(r, g, b, 255))

mask = Image.new("L", (SIZE, SIZE), 0)
m = ImageDraw.Draw(mask)
m.rounded_rectangle([0, 0, SIZE, SIZE], radius=int(SIZE * 0.23), fill=255)
img.putalpha(mask)

cx, cy = SIZE // 2, SIZE // 2 + SIZE * 0.02
R = SIZE * 0.30
width = int(SIZE * 0.075)
d.arc([cx - R, cy - R, cx + R, cy + R], start=-55, end=260, fill=(255, 255, 255, 255), width=width)

dot_r = SIZE * 0.045
d.ellipse([cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r], fill=(255, 255, 255, 255))

lx, ly = cx + SIZE * 0.055, cy - R - SIZE * 0.005
d.ellipse([lx - SIZE * 0.055, ly - SIZE * 0.028, lx + SIZE * 0.055, ly + SIZE * 0.028], fill=(45, 164, 120, 255))

out = "/home/z/my-project/pomodoro/public"
os.makedirs(out, exist_ok=True)
img.resize((512, 512), Image.LANCZOS).save(os.path.join(out, "icon-512.png"))
img.resize((192, 192), Image.LANCZOS).save(os.path.join(out, "icon-192.png"))
img.resize((180, 180), Image.LANCZOS).save(os.path.join(out, "apple-touch-icon.png"))
img.resize((32, 32), Image.LANCZOS).save(os.path.join(out, "favicon-32.png"))
print("icons written")
