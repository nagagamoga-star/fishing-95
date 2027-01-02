"""Write WebP copies of Saltwake textures. JPEG/PNG originals are not required at runtime."""
from pathlib import Path
from PIL import Image

ROOT = Path("/workspace/src/adventure/public/assets")
PHONE = ROOT / "tex" / "phone"


def save_webp(src: Path, dest: Path, max_edge: int, quality: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src)
    im = im.convert("RGBA") if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")
    w, h = im.size
    scale = min(1.0, max_edge / max(w, h))
    if scale < 1:
        im = im.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.Resampling.LANCZOS)
    im.save(dest, "WEBP", quality=quality, method=4)


def main() -> None:
    count = 0
    for src in list((ROOT / "tex").glob("*.jpg")) + list((ROOT / "tex").glob("*.png")):
        save_webp(src, src.with_suffix(".webp"), 1024, 78)
        save_webp(src, PHONE / (src.stem + ".webp"), 512, 72)
        count += 1
    for src in ROOT.glob("models/**/textures/*"):
        if src.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
            continue
        save_webp(src, src.with_suffix(".webp"), 1024, 76)
        count += 1
    for gltf in ROOT.glob("models/**/*.gltf"):
        text = gltf.read_text()
        updated = text.replace(".jpg", ".webp").replace(".png", ".webp")
        if updated != text:
            gltf.write_text(updated)
    print(f"compressed {count} textures")


if __name__ == "__main__":
    main()
