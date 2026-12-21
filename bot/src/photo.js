import sharp from "sharp";
import axios from "axios";
const max = 5 * 1024 * 1024;
export async function cleanPhoto(input) {
  if (input.length > max) throw Error();
  const image = sharp(input, { limitInputPixels: 16000000, failOn: "warning" });
  if ((await image.metadata()).format !== "jpeg") throw Error();
  // Always upload newly encoded pixels. Never forward or reuse the incoming file ID.
  const source = await image
    .rotate()
    .resize(1440, 1440, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  const thumb = await sharp(source)
    .resize(144, 144, { fit: "inside" })
    .jpeg({ quality: 45 })
    .toBuffer();
  return { source, thumbnail: thumb.toString("base64") };
}
export async function receivePhoto(ctx, photo) {
  if (photo.file_size > max) throw Error();
  const url = await ctx.telegram.getFileLink(photo.file_id);
  if (url.origin !== "https://api.telegram.org") throw Error();
  const { data } = await axios.get(url.href, {
    responseType: "arraybuffer",
    maxContentLength: max,
    maxRedirects: 0,
    timeout: 12000,
  });
  return cleanPhoto(data);
}
