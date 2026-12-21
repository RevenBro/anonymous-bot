import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { cleanPhoto } from "../src/photo.js";
test("Photo metadata is stripped and previews fit the API budget", async () => {
  const input = await sharp({
    create: { width: 1600, height: 800, channels: 3, background: "blue" },
  })
    .withExif({ IFD0: { Artist: "private" } })
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(input).metadata()).exif);
  const { source, thumbnail } = await cleanPhoto(input);
  const meta = await sharp(source).metadata();
  assert.equal(meta.width, 1440);
  assert.equal(meta.exif, undefined);
  assert.ok(thumbnail.length < 22000);
  await assert.rejects(cleanPhoto(Buffer.from("bad")));
});
