// Generates PNG app icons from public/icons/icon.svg. Run: node scripts/make-icons.mjs
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const dir = new URL("../public/icons/", import.meta.url);
const svg = await readFile(new URL("icon.svg", dir));

const out = (name) => fileURLToPath(new URL(name, dir));

for (const size of [192, 512]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(out(`icon-${size}.png`));
}
await sharp(svg, { density: 384 }).resize(180, 180).flatten({ background: "#2f5bea" }).png().toFile(out("apple-touch-icon.png"));

// Maskable: icon centered inside a safe zone on a full-bleed background.
const inner = await sharp(svg, { density: 384 }).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#2f5bea" } })
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile(out("maskable-512.png"));

// Monochrome badge for Android's status bar.
const badge = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path d="M48 14c-12 0-20 9-20 21v14l-8 10h56l-8-10V35c0-12-8-21-20-21zM40 66a8 8 0 0 0 16 0z" fill="#fff"/></svg>`,
);
await sharp(badge).resize(96, 96).png().toFile(out("badge-96.png"));
console.log("icons written");
