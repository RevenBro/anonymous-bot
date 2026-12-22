import sharp from "sharp";
import { Markup } from "telegraf";
import { qr, personalLink } from "./qr.js";
const button = Markup.button.callback;
const colors = [
  ["Binafsha", "#3921aa", "#9875ff"],
  ["Okean", "#003655", "#03bab0"],
  ["Shafaq", "#a01854", "#ff9350"],
];
const themes = [
  "Yulduzlar",
  "To‘lqin",
  "Mozaika",
  "Gullar",
  "Retro",
  "Tog‘lar",
  "Sayyoralar",
];
const palettes = [
  ["Yarim tun", "#070d31", "#474593"],
  ["Zumrad", "#022f3d", "#139578"],
  ["Anor", "#5b0d37", "#db405c"],
  ["Qahva", "#331c27", "#b26638"],
  ["Safir", "#151748", "#116db0"],
];
function art(style) {
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  switch (Math.floor((style - 3) / 5)) {
    case 0:
      return repeat(
        120,
        (i) =>
          `<path transform="translate(${(i * 787) % 1080} ${(i * i * 79) % 1920}) scale(${0.2 + (i % 6) / 5})" fill="white" opacity=".58" d="M0-16Q1-1 12 0Q1 1 0 16Q-1 1-12 0Q-1-1 0-16"/>`,
      );
    case 1:
      return repeat(
        55,
        (i) =>
          `<path d="M-50 ${i * 42 - 155} q320 220 620 0t620 0" fill="none" stroke="white" opacity=".2" stroke-width="${(i % 4) + 1}"/>`,
      );
    case 2:
      return repeat(
        104,
        (i) =>
          `<path transform="translate(${(i % 8) * 140} ${Math.floor(i / 8) * 155})" d="M0 0H140V155Z" fill="white" opacity="${((i * 13) % 8) * 0.027}"/>`,
      );
    case 3:
      return [
        [40, 80],
        [1000, 1560],
        [50, 1890],
        [1080, 460],
      ]
        .map(([x, y]) =>
          repeat(
            12,
            (i) =>
              `<ellipse cx="0" cy="155" rx="56" ry="135" transform="translate(${x} ${y}) rotate(${i * 30})" fill="white" opacity=".11"/>`,
          ),
        )
        .join("");
    case 4:
      return repeat(
        22,
        (i) =>
          `<rect x="${i * 13}" y="${i * 13}" width="${1080 - i * 26}" height="${1920 - i * 26}" rx="170" stroke="#ffe4b7" fill="none" stroke-width="6" opacity="${0.5 - i * 0.022}"/>`,
      );
    case 6:
      return (
        '<circle cx="860" cy="238" r="99" fill="#ffe0a1"/><ellipse cx="860" cy="238" rx="163" ry="32" fill="none" stroke="white" stroke-width="11" transform="rotate(-24 860 238)"/><circle cx="84" cy="1620" r="210" fill="#ffaddb" opacity=".35"/>' +
        repeat(
          70,
          (i) =>
            '<circle cx="' +
            ((i * 233) % 1080) +
            '" cy="' +
            ((i * i * 97) % 1920) +
            '" r="' +
            (2 + (i % 4)) +
            '" fill="white" opacity=".74"/>',
        )
      );
    case 5:
      return (
        '<circle cx="880" cy="210" r="115" fill="#fff3c6" opacity=".86"/>' +
        repeat(
          5,
          (i) =>
            `<path transform="translate(0 ${i * 110})" d="M0 1280L175 1080L440 1390L790 1030L1080 1240V1920H0Z" fill="#090e26" opacity=".19"/>`,
        )
      );
  }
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
export async function renderStory(text, link, design, answer = "") {
  const [, a, b] = design < 3 ? colors[design] : palettes[(design - 3) % 5];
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
  const reply = answer.replace(/[\p{Cc}\s]+/gu, " ").trim();
  if (reply) {
    await add(excerpt, 64, 774, 300, 645, "#1b1930");
    await add("MENING JAVOBIM", 32, 740, 46, 861, a);
    await add(reply, 55, 774, 227, 1030, a);
  } else await add(excerpt, 82, 774, 610, 815, "#1b1930");
  await add("Menga ham anonim yozing", 41, 930, 70, 1712);
  parts.push({ input: await qr(link, 248), left: 416, top: 1375 });
  return sharp(svg).composite(parts).jpeg({ quality: 92 }).toBuffer();
}
export function storyActions(bot, post, name) {
  bot.action(/^styles:([a-f0-9]{24})$/, (ctx) => {
    const id = ctx.match[1];
    return ctx.reply(
      "Stories uchun dizayn tanlang. Kartochkada xabar matni va shaxsiy QR-kodingiz bo‘ladi. 300 belgidan uzun matn qisqartiriladi. Suratning faqat izohi olinadi. Ulashishdan oldin matnni tekshiring.",
      Markup.inlineKeyboard([
        colors.map(([title], i) => button(title, "story:" + id + ":" + i)),
        ...[0, 2, 4, 6].map((offset) =>
          themes
            .slice(offset, offset + 2)
            .map((title, i) =>
              button("💎 " + title, "theme:" + id + ":" + (offset + i)),
            ),
        ),
        [button("🏠 Menyu", "home")],
      ]),
    );
  });
  bot.action(/^theme:([a-f0-9]{24}):([0-6])$/, async (ctx) => {
    const { premium } = await post("/plan", { actor: ctx.state.actor });
    if (!premium)
      return ctx.reply(
        "💎 Bu uslub Premium tarifida mavjud.",
        Markup.inlineKeyboard([[button("Tariflarni ko‘rish", "premium")]]),
      );
    const id = ctx.match[1],
      theme = Number(ctx.match[2]);
    return ctx.reply(
      themes[theme] + " · Rang tanlang",
      Markup.inlineKeyboard([
        ...palettes.map(([title], i) => [
          button(title, "story:" + id + ":" + (3 + theme * 5 + i)),
        ]),
        [button("⬅️ Dizaynlar", "styles:" + id)],
      ]),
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
    return ctx.replyWithDocument(
      { source, filename: "story.jpg" },
      {
        caption:
          "Stories uchun tayyor · 9:16\nTelegram hikoyasini oching yoki rasmni saqlang. Shaxsiy havolangiz:\n" +
          personalLink(name, data.code),
        ...Markup.inlineKeyboard([
          ...(process.env.RENDER_EXTERNAL_URL
            ? [
                [
                  Markup.button.webApp(
                    "📲 Storyga joylash",
                    process.env.RENDER_EXTERNAL_URL +
                      "/mini/?story=" +
                      ctx.match[1] +
                      "&design=" +
                      design,
                  ),
                ],
                [
                  Markup.button.webApp(
                    "✍️ Javob qo‘shish",
                    process.env.RENDER_EXTERNAL_URL +
                      "/mini/?story=" +
                      ctx.match[1] +
                      "&design=" +
                      design +
                      "&edit=1",
                  ),
                ],
              ]
            : []),
          [button("🎨 Boshqa dizayn", "styles:" + ctx.match[1])],
        ]),
      },
    );
  });
}
