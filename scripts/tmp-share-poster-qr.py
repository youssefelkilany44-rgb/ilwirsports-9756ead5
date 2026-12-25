import sys
p = "src/lib/share-poster.ts"
s = open(p, encoding="utf-8").read()
if "api.qrserver.com" not in s:
    print("already patched")
    sys.exit(0)

marker = " * Pure 2D canvas, no React. Produces a 4:5 PNG blob ready for WhatsApp/IG share.\n */\n"
if marker not in s:
    print("ERROR: header marker not found")
    sys.exit(1)
if 'import QRCode from "qrcode";' not in s:
    s = s.replace(marker, marker + '\nimport QRCode from "qrcode";\n', 1)
    s = s.replace('import QRCode from "qrcode";\n\n\n', 'import QRCode from "qrcode";\n\n', 1)

old_qr = '''/* Lightweight QR: uses a public renderer (no extra deps).
 * Falls back to a placeholder square if the fetch fails. */
async function drawQR(
  g: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
) {
  // white backing
  roundRect(g, x - 12, y - 12, size + 24, size + 24, 18);
  g.fillStyle = "#fff";
  g.fill();
  try {
    const src = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=0&data=${encodeURIComponent(url)}`;
    const img = await loadImage(src);
    g.drawImage(img, x, y, size, size);
  } catch {
    g.fillStyle = "#111";
    g.fillRect(x, y, size, size);
    g.fillStyle = "#fff";
    g.font = "600 18px sans-serif";
    g.textAlign = "center";
    g.fillText("QR", x + size / 2, y + size / 2);
    g.textAlign = "left";
  }
}'''

new_qr = '''/* Client-side QR via the bundled `qrcode` lib (no network round-trip,
 * same renderer as PlayerShareSheet). Falls back to a placeholder square
 * only if local generation fails. */
async function drawQR(
  g: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
) {
  // white backing
  roundRect(g, x - 12, y - 12, size + 24, size + 24, 18);
  g.fillStyle = "#fff";
  g.fill();
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      width: size,
      margin: 0,
      errorCorrectionLevel: "M",
      color: { dark: "#050707", light: "#FFFFFF" },
    });
    const img = await loadImage(dataUrl);
    g.drawImage(img, x, y, size, size);
  } catch {
    g.fillStyle = "#111";
    g.fillRect(x, y, size, size);
    g.fillStyle = "#fff";
    g.font = "600 18px sans-serif";
    g.textAlign = "center";
    g.fillText("QR", x + size / 2, y + size / 2);
    g.textAlign = "left";
  }
}'''

if old_qr not in s:
    print("ERROR: drawQR block not found")
    sys.exit(1)
s = s.replace(old_qr, new_qr, 1)
if "api.qrserver.com" in s:
    print("ERROR: qrserver reference still present")
    sys.exit(1)
open(p, "w", encoding="utf-8").write(s)
print("patched", len(s))
