import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const socialSource = process.argv[2];
if (!socialSource) {
  throw new Error("Pass the generated social-card source path.");
}

const publicDir = resolve("public");
await sharp(await readFile(socialSource))
  .resize(1200, 630, { fit: "cover", position: "centre" })
  .png({ compressionLevel: 9 })
  .toFile(resolve(publicDir, "og.png"));

const icon = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <radialGradient id="bg" cx="72%" cy="20%" r="95%">
        <stop offset="0" stop-color="#17323a"/>
        <stop offset="0.55" stop-color="#0b1115"/>
        <stop offset="1" stop-color="#07090d"/>
      </radialGradient>
      <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation="18"/>
      </filter>
    </defs>
    <rect width="512" height="512" rx="116" fill="url(#bg)"/>
    <rect x="80" y="136" width="352" height="240" rx="64" fill="#10171b" stroke="#667279" stroke-width="8"/>
    <path d="M178 136l28-44h100l28 44" fill="#10171b" stroke="#667279" stroke-width="8" stroke-linejoin="round"/>
    <circle cx="256" cy="256" r="105" fill="#9cff57" opacity=".24" filter="url(#glow)"/>
    <circle cx="256" cy="256" r="82" fill="#050708" stroke="#9cff57" stroke-width="13"/>
    <circle cx="256" cy="256" r="49" fill="#14272b" stroke="#69e4ef" stroke-width="7"/>
    <circle cx="236" cy="234" r="13" fill="#f4f7f6" opacity=".8"/>
    <circle cx="374" cy="190" r="13" fill="#9cff57"/>
  </svg>
`);

for (const [name, size] of [
  ["icon-512.png", 512],
  ["icon-192.png", 192],
  ["apple-touch-icon.png", 180],
]) {
  await sharp(icon).resize(size, size).png({ compressionLevel: 9 }).toFile(
    resolve(publicDir, name),
  );
}
