import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import jsQR from "jsqr";
import { renderStory } from "../src/story.js";
test("Story fits Telegram, escapes markup and includes a readable owner QR", async () => {
  const url = "https://t.me/anonimsuxbat_app?start=Ab_cdefghijk1234567890";
  const source = await renderStory(
    "Salom! <b> & 🌙 " + "savol ".repeat(100),
    url,
    0,
  );
  const meta = await sharp(source).metadata();
  assert.equal(meta.width, 1080);
  assert.equal(meta.height, 1920);
  const pixels = await sharp(source)
    .extract({ left: 400, top: 1360, width: 280, height: 280 })
    .ensureAlpha()
    .raw()
    .toBuffer();
  assert.equal(jsQR(new Uint8ClampedArray(pixels), 280, 280).data, url);
});
