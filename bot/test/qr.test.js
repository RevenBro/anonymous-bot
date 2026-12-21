import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import jsQR from "jsqr";
import { personalLink, qr } from "../src/qr.js";
test("Personal QR resolves to the inbox, never to the invite program", async () => {
  const url = personalLink("unitbot", "A_1-123456789012345678");
  assert.equal(url, "https://t.me/unitbot?start=A_1-123456789012345678");
  const data = await sharp(await qr(url))
    .ensureAlpha()
    .raw()
    .toBuffer();
  assert.equal(jsQR(new Uint8ClampedArray(data), 900, 900).data, url);
});
