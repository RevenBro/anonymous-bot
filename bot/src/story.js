import sharp from "sharp";
import { Markup } from "telegraf";
import { qr, personalLink } from "./qr.js";
const button = Markup.button.callback;
const colors = [
  ["Binafsha", "#3921aa", "#9875ff"],
  ["Okean", "#003655", "#03bab0"],
  ["Shafaq", "#a01854", "#ff9350"],
];
function art(style) {
  return Array.from(
    { length: 11 },
    (_, i) =>
      '<circle cx="' +
      (i % 2 ? 1080 : 0) +
      '" cy="' +
      (i % 2 ? 1700 : 140) +
      '" r="' +
      (100 + i * 60) +
      '" fill="none" stroke="white" stroke-width="3" opacity=".18"/>',
  ).join("");
}
async function label(value, font, width, height, color) {
  const text = value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return sharp({
    text: {
      text: '<span foreground="' + color + '">' + text + "</span>",
      font: "Sans Bold " + font,
      width,
      wrap: "word-char",
      align: "center",
      rgba: true,
      spacing: 10,
    },
  })
    .resize(width, height, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });
}
export async function renderStory(text, link, design) {
  const [, a, b] = colors[design];
  const svg =
    Buffer.from(`<svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">
 <defs><linearGradient id="bg" x2="0.8" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
 <rect width="1080" height="1920" fill="url(#bg)"/>${art(design)}
 <rect x="77" y="414" rx="65" width="926" height="842" fill="#160631" opacity=".14"/>
 <path d="M420 1220 L340 1334 L570 1220Z" fill="white"/>
 <rect x="77" y="388" rx="65" width="926" height="842" fill="white"/>
 <circle cx="540" cy="388" r="74" fill="${a}" stroke="white" stroke-width="9"/>
 <path d="M500 367H580V411H500Z M500 367L540 396L580 367" fill="none" stroke="white" stroke-width="7" stroke-linejoin="round"/>
 <rect x="401" y="1360" width="278" height="278" rx="32" fill="white"/>
 </svg>`);
  const parts = [];
  async function add(str, size, width, height, y, color = "white") {
    const { data, info } = await label(str, size, width, height, color);
    parts.push({
      input: data,
      left: Math.round((1080 - info.width) / 2),
      top: Math.round(y - info.height / 2),
    });
    return info.height;
  }
  await add("ANONIM SUHBAT", 42, 840, 65, 238);
  const value = text.replace(/[\p{Cc}\s]+/gu, " ").trim();
  const pieces = Array.from(
    new Intl.Segmenter("uz").segment(value),
    (x) => x.segment,
  );
  const excerpt =
    pieces.length > 300 ? pieces.slice(0, 297).join("") + "…" : value;
  await add(excerpt, 82, 774, 610, 815, "#1b1930");
  await add("Menga ham anonim yozing", 41, 930, 70, 1712);
  parts.push({ input: await qr(link, 248), left: 416, top: 1375 });
  return sharp(svg).composite(parts).jpeg({ quality: 92 }).toBuffer();
}
export function storyActions(bot, post, name) {
  bot.action(/^styles:([a-f0-9]{24})$/, (ctx) => {
    const id = ctx.match[1];
    return ctx.reply(
      "Stories uchun dizayn tanlang. Kartochkada xabar matni va shaxsiy QR-kodingiz bo‘ladi. 300 belgidan uzun matn qisqartiriladi. Suratning faqat izohi olinadi. Ulashishdan oldin matnni tekshiring.",
      Markup.inlineKeyboard(
        colors.map(([title], i) => [button(title, "story:" + id + ":" + i)]),
      ),
    );
  });
  bot.action(/^story:([a-f0-9]{24}):(\d{1,2})$/, async (ctx) => {
    const design = Number(ctx.match[2]);
    const data = await post("/story", {
      actor: ctx.state.actor,
      id: ctx.match[1],
      design,
    });
    const source = await renderStory(
      data.text,
      personalLink(name, data.code),
      design,
    );
    return ctx.replyWithPhoto(
      { source, filename: "story.jpg" },
      {
        caption:
          "Stories uchun tayyor · 9:16\nRasmni saqlab, Instagram yoki Telegram hikoyangizga joylang.",
      },
    );
  });
}
