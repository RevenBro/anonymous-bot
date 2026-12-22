import { Telegraf, Markup } from "telegraf";
import { createHash } from "node:crypto";
import { storyActions } from "./story.js";
import { personalLink, qr } from "./qr.js";
import { receivePhoto } from "./photo.js";
import { payments, purchases } from "./stars.js";
const button = Markup.button.callback;
const keyboard = Markup.inlineKeyboard;
const reactions = ["❤️", "😂", "👍", "😮", "😢"];
const menu = keyboard([
  [button("🔗 Havolam", "link"), button("📤 Ulashish", "share")],
  [button("📥 Arxiv", "archive"), button("💬 Suhbatlar", "chats")],
  [button("✨ Kun savoli", "daily:0"), button("📊 Statistika", "stats")],
  [button("💎 Premium", "premium"), button("🗺 Bot xaritasi", "help")],
  ...(process.env.RENDER_EXTERNAL_URL
    ? [
        [
          Markup.button.webApp(
            "✨ Ilovani ochish",
            process.env.RENDER_EXTERNAL_URL + "/mini/",
          ),
        ],
      ]
    : []),
]);
const help =
  "Shaxsiy havola olish uchun /start ni bosing. Xabar yuborish uchun do‘stingiz havolasini oching va matn kiriting. Bekor qilish uchun /cancel ni bosing.";
const about =
  "Bot yuboruvchining profilini ko‘rsatmaydi. Shaxsiy ma’lumot yozmang. Shikoyat qilingan xabarlarni moderatorlar o‘qishi mumkin.";
const errors = {
  premium: "Bu imkoniyat Premium uchun. Tariflar /premium",
  taken:
    "Bu nom band yoki xizmat uchun ajratilgan. /nom orqali boshqasini tanlang.",
  assigned: "Havolangiz nomi allaqachon tanlangan. Uni /start orqali ko‘ring.",
  noCaption: "Izohsiz suratdan matnli kartochka yaratib bo‘lmaydi.",
  register: "Avval /start orqali shaxsiy havolangizni oling.",
  promo: "Promokod yaroqsiz, muddati tugagan yoki avval ishlatilgan.",
  reacted: "Bu xabarga allaqachon munosabat bildirgansiz.",
  expired: "Javob muddati tugagan yoki javob allaqachon yuborilgan.",
  offline: "Bot vaqtincha ishlamayapti.",
  blocked: "Hisobingiz bloklangan.",
  missing: "Havola yoki xabar topilmadi.",
  self: "O‘zingizga xabar yubora olmaysiz.",
  slow: "Biroz kuting va takroriy xabar yubormang.",
  length: "Xabaringiz juda uzun.",
  spam: "Xabar spamga o‘xshaydi.",
  "Invalid request": "Havola yoki xabar noto‘g‘ri.",
};
export function createBot(token, name, post) {
  const bot = new Telegraf(token);
  const sessions = new Map(),
    traffic = new Map();
  setInterval(() => {
    for (const map of [sessions, traffic])
      for (const [k, v] of map) if (v.until < Date.now()) map.delete(k);
  }, 30000).unref();
  payments(bot, post, sessions);
  bot.use(async (ctx, next) => {
    if (
      ctx.chat?.type !== "private" ||
      !ctx.from ||
      ctx.from.is_bot ||
      (!ctx.message && !ctx.callbackQuery)
    )
      return;
    const actor = String(ctx.from.id);
    ctx.state.actor = actor;
    let entry = traffic.get(actor);
    if (!entry || entry.until < Date.now())
      traffic.set(actor, (entry = { until: Date.now() + 10000, count: 0 }));
    if (++entry.count > 10) return;
    if (ctx.callbackQuery) await ctx.answerCbQuery().catch(() => {});
    return next();
  });
  async function account(ctx, action, invite, storySource) {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const data = await post("/account", {
      actor,
      firstName: ctx.from.first_name,
      invite,
      storySource,
      username: ctx.from.username,
    });
    const link = personalLink(name, data.alias || data.code);
    if (action === "qr")
      return ctx.replyWithPhoto(
        { source: await qr(link), filename: "anonim-qr.png" },
        { caption: "💬 Menga anonim xabar yozing!\n\n" + link },
      );
    if (action === "share")
      return ctx.reply(
        "Havolangizni do‘stlaringizga yuboring:",
        keyboard([
          [
            Markup.button.url(
              "Ulashish",
              "https://t.me/share/url?url=" +
                encodeURIComponent(link) +
                "&text=" +
                encodeURIComponent("Menga anonim xabar yozing!"),
            ),
          ],
        ]),
      );
    if (action === "stats")
      return ctx.reply(
        "📊 Statistika\n\n📥 Qabul qilingan xabarlar: " +
          data.received +
          "\n📲 Story havolasi ochilishi: " +
          data.storyOpens +
          "\n🌱 Story orqali yangi hisoblar: " +
          data.storySignups +
          "\n\nTakroriy ochilishlar ham sanaladi. Yangi hisob faqat story orqali kelib, xabardan so‘ng shaxsiy havola olganda sanaladi.",
        menu,
      );
    return ctx.reply(
      data.welcome +
        "\n\n🔗 Shaxsiy havolangiz\n" +
        link +
        (data.alias
          ? "\n\nDoimiy havola\n" + personalLink(name, data.code)
          : "") +
        "\n\nHavolani ulashing va anonim xabar oling.\n🗺 /help — bot xaritasi va qo‘llanma",
      action === "link"
        ? keyboard([
            [button("📤 Ulashish", "share"), button("🔳 QR-kod", "qr")],
            ...(data.alias ? [] : [[button("💎 Nom tanlash", "alias")]]),
            [button("🏠 Menyu", "home")],
          ])
        : menu,
    );
  }
  bot.start(async (ctx) => {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const code = ctx.startPayload;
    if (/^ref_[A-Za-z0-9_-]{22}$/.test(code))
      return ctx.reply(
        "🎁 Sizni Anonim Suhbatga taklif qilishdi. Shaxsiy havola olsangiz, yangi hisob taklif sifatida sanaladi. Ismingiz taklif qilgan odamga ko‘rsatilmaydi.",
        keyboard([[button("Havola olish", "join:" + code.slice(4))]]),
      );
    if (code === "premium") return premium(ctx);
    if (!code) return account(ctx);
    const data = await post("/open", { actor, code });
    sessions.set(actor, { code, until: Date.now() + 600000 });
    return ctx.reply(
      data.welcome +
        (data.question ? "\n\n💬 " + data.question : "") +
        "\n\nAnonim xabaringizni yozing (ko‘pi bilan " +
        data.maxLength +
        " belgi) yoki bitta rasm yuboring. Yuz, manzil va yozuvlar sizni tanitishi mumkin.\nBekor qilish: /cancel",
    );
  });
  bot.command("cancel", (ctx) => {
    sessions.delete(ctx.state.actor);
    return ctx.reply("Bekor qilindi.", menu);
  });
  function home(ctx) {
    sessions.delete(ctx.state.actor);
    return ctx.reply(
      "🏠 Asosiy menyu\n🗺 /help — bot xaritasi va batafsil qo‘llanma",
      menu,
    );
  }
  bot.command("menu", home);
  bot.action(/^fromstory:([A-Za-z0-9_-]{22})$/, (ctx) =>
    account(ctx, "link", undefined, ctx.match[1]),
  );
  async function daily(ctx, index = 0) {
    sessions.delete(ctx.state.actor);
    const items = await post("/questions", { actor: ctx.state.actor });
    const { question, payload } = items[index % items.length];
    const url = personalLink(name, payload);
    const share =
      "https://t.me/share/url?url=" +
      encodeURIComponent(url) +
      "&text=" +
      encodeURIComponent(question + "\nAnonim javob yozing 💬");
    const options = keyboard([
      [Markup.button.url("📤 Savolni ulashish", share)],
      [
        button("🔄 Boshqa savol", "daily:" + ((index + 1) % items.length)),
        button("🏠 Menyu", "home"),
      ],
    ]);
    const text = "✨ Kun savoli\n\n" + question + "\n\n" + url;
    if (
      ctx.callbackQuery &&
      ctx.callbackQuery.message?.text?.startsWith("✨ Kun savoli")
    )
      return ctx.editMessageText(text, options);
    return ctx.reply(text, options);
  }
  bot.command("savol", (ctx) => daily(ctx));
  bot.action(/^daily:(\d{1,2})$/, (ctx) => daily(ctx, Number(ctx.match[1])));
  storyActions(bot, post, name);
  bot.action(/^join:([A-Za-z0-9_-]{22})$/, (ctx) =>
    account(ctx, null, ctx.match[1]),
  );
  const localDate = (date) =>
    new Date(date).toLocaleString("en-GB", {
      timeZone: "Asia/Tashkent",
      dateStyle: "short",
      timeStyle: "short",
    });
  async function premium(ctx) {
    sessions.delete(ctx.state.actor);
    const p = await post("/plan", { actor: ctx.state.actor });
    return ctx.reply(
      (p.premium
        ? "💎 Premium · " + localDate(p.until) + " gacha (Toshkent)"
        : "👤 Oddiy tarif") +
        "\n\nKuniga " +
        p.daily +
        " ta xabar\nXabar uzunligi: " +
        p.maxLength +
        " belgi\nArxiv: " +
        p.archive +
        " kun\nRasmlar: " +
        (p.premium ? 30 : 3) +
        " ta/kun\nStories: " +
        (p.premium ? 38 : 3) +
        " dizayn\n\n💎 Premium bilan havolangizga nom tanlaysiz. Kuniga 200 ta xabar, 30 ta rasm va 90 kunlik arxiv mavjud. Anonimlik ikkala tarifda ham saqlanadi.",
      keyboard([
        ...(p.premium
          ? [
              [
                button(
                  p.alias ? "🔗 Havolam" : "🔗 Nom tanlash",
                  p.alias ? "link" : "alias",
                ),
              ],
            ]
          : []),
        ...Object.entries(p.prices).map(([days, stars]) => [
          button(days + " kun · " + stars + " ⭐", "buy:" + days),
        ]),
        [button("🎟 Promokod", "promo"), button("🎁 Taklif qilish", "invite")],
        [button("To‘lov bo‘yicha yordam", "support")],
        [button("🏠 Menyu", "home")],
      ]),
    );
  }
  bot.command("premium", premium);
  purchases(bot, post, sessions);
  bot.action("premium", premium);
  bot.action("invite", async (ctx) => {
    sessions.delete(ctx.state.actor);
    const p = await post("/plan", { actor: ctx.state.actor });
    const url = "https://t.me/" + name + "?start=ref_" + p.code;
    return ctx.reply(
      "🎁 Yangi hisoblar: " +
        p.invites +
        "\n\nHar bir bosqichda qo‘shimcha Premium kunlari beriladi.\n" +
        Object.entries(p.rewards)
          .map(([n, d]) => n + " ta do‘st → " + d + " kun")
          .join("\n") +
        "\n\nTaklif havolasi:\n" +
        url +
        "\n\nAnonim xabarlar taklif hisoblanmaydi.",
      keyboard([
        [
          Markup.button.url(
            "Ulashish",
            "https://t.me/share/url?url=" + encodeURIComponent(url),
          ),
        ],
        [button("🏠 Menyu", "home")],
      ]),
    );
  });
  bot.action("promo", (ctx) => {
    sessions.set(ctx.state.actor, { promo: true, until: Date.now() + 300000 });
    return ctx.reply(
      "🎟 Promokodni kiriting. Bekor qilish uchun /cancel ni bosing.",
    );
  });
  bot.action("home", home);
  async function chats(ctx, before) {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const { items, more } = await post("/chats", { actor, before });
    const rows = items.map((m) => [
      button(
        (m.turn ? "↩️ " : "⏳ ") + m.preview.replace(/\s+/g, " "),
        "thread:" + m.id,
      ),
    ]);
    if (more) rows.push([button("Keyingi sahifa", "chats:" + items.at(-1).id)]);
    rows.push([button("🏠 Asosiy menyu", "home")]);
    return ctx.reply(
      (items.length
        ? "💬 Suhbatlar\n↩️ Javob berishingiz mumkin\n⏳ Javob kutilmoqda"
        : "Hozircha faol suhbat yo‘q.") +
        "\n\nSuhbat oxirgi xabardan keyin 24 soatgacha saqlanadi. Server qayta ishga tushsa, suhbat tugaydi.",
      { ...keyboard(rows), protect_content: true },
    );
  }
  bot.command("chats", (ctx) => chats(ctx));
  bot.action(/^chats(?::([a-f0-9]{24}))?$/, (ctx) => chats(ctx, ctx.match[1]));
  bot.action(/^thread:([a-f0-9]{24})$/, async (ctx) => {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const { items, last, turn } = await post("/thread", {
      actor,
      id: ctx.match[1],
    });
    const rows = turn
      ? [
          [
            button("↩️ Javob berish", "reply:" + last),
            button("🚩 Shikoyat", "report:" + last),
          ],
        ]
      : [];
    rows.push(
      [button("Suhbatni tugatish", "end:" + last)],
      [button("⬅️ Suhbatlar", "chats")],
    );
    let chunk = "💬 So‘nggi xabarlar";
    for (const m of items) {
      const line = (m.mine ? "Siz" : "Anonim") + " › " + m.text;
      if (chunk.length + line.length + 2 > 4096) {
        await ctx.reply(chunk, {
          protect_content: true,
          link_preview_options: { is_disabled: true },
        });
        chunk = line;
      } else chunk += "\n\n" + line;
    }
    return ctx.reply(chunk, {
      ...keyboard(rows),
      protect_content: true,
      link_preview_options: { is_disabled: true },
    });
  });
  bot.action(/^end:([a-f0-9]{24})$/, (ctx) =>
    ctx.reply(
      "Suhbat ikkala tomon uchun ham tugaydi. Davom etasizmi?",
      keyboard([
        [
          button("Ha, tugatish", "close:" + ctx.match[1]),
          button("Yo‘q", "chats"),
        ],
      ]),
    ),
  );
  bot.action(/^close:([a-f0-9]{24})$/, async (ctx) => {
    sessions.delete(ctx.state.actor);
    await post("/thread", {
      actor: ctx.state.actor,
      id: ctx.match[1],
      close: true,
    });
    return ctx.reply("Suhbat tugatildi.", menu);
  });
  bot.action(/^archive(?::([a-f0-9]{24}))?$/, async (ctx) => {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const {
      items,
      more,
      days = 7,
    } = await post("/archive", {
      actor,
      before: ctx.match[1],
    });
    if (!items.length)
      return ctx.reply(
        "📥 So‘nggi " + days + " kunda havolangiz orqali xabar kelmagan.",
        menu,
      );
    for (const m of items) {
      const date = new Date(m.createdAt).toLocaleString("en-GB", {
        timeZone: "Asia/Tashkent",
        dateStyle: "short",
        timeStyle: "short",
      });
      const caption =
        "📥 " +
        date +
        " · Toshkent\n\n" +
        (m.question ? "💬 " + m.question + "\n\n" : "") +
        m.content;
      const options = {
        protect_content: true,
        link_preview_options: { is_disabled: true },
        ...keyboard(
          m.isReported
            ? []
            : [
                [button("🎨 Stories", "styles:" + m._id)],
                [button("🚩 Shikoyat qilish", "report:" + m._id)],
              ],
        ),
      };
      if (m.photoId)
        await ctx.replyWithPhoto(m.photoId, {
          ...options,
          caption,
          has_spoiler: true,
        });
      else await ctx.reply(caption, options);
    }
    return ctx.reply(
      "Havolangizga kelgan xabarlar · oxirgi " + days + " kun",
      keyboard([
        ...(more
          ? [[button("Oldingi xabarlar", "archive:" + items.at(-1)._id)]]
          : []),
        [button("🏠 Asosiy menyu", "home")],
      ]),
    );
  });
  const guide = (ctx) => {
    sessions.delete(ctx.state.actor);
    return ctx.reply(
      `🗺 ANONIM SUHBAT · Bot xaritasi

1 · Xabar olish
/start — doimiy havolangizni oling. “Ulashish” orqali do‘stlarga yuboring yoki profilingizga joylang. “Havolam” ichida QR-kod va nom tanlash bor. /qr kodni darhol beradi.

2 · Anonim yozish
Do‘stingiz havolasini oching, Start ni bosing va 10 daqiqa ichida matn yoki bitta surat yuboring. O‘zingizga yozib bo‘lmaydi. /cancel yozishni bekor qiladi.

3 · Suhbatlar va xavfsizlik
Xabar ostidan javob yoki reaksiya yuboring. /chats faol suhbatlarni ochadi. Ular 24 soatgacha yoki server qayta ishga tushguncha saqlanadi. Bezovta qilgan xabarni “Shikoyat qilish” orqali yuboring. ${about}

4 · Arxiv va hikoyalar
/menu → Arxiv → 🎨 Stories → dizayn → Storyga joylash. Kartochkada 300 belgigacha matn va QR-kod bo‘ladi. Suratning faqat izohi olinadi. Joylashdan oldin shaxsiy ma’lumotlarni tekshiring. Bosiladigan stiker Telegram Premium talab qiladi.

“Javob qo‘shish” → 160 belgigacha yozing → “Kartochkani yangilash”. Javob hikoyaga tushadi, suhbatga yuborilmaydi. Statistikada story havolasining ochilishlari va xabardan keyin havola olgan yangi hisoblar alohida ko‘rinadi.

5 · Ko‘proq javob olish
/savol — kun savolini tanlang va ulashing. “Statistika” natijalarni ko‘rsatadi. “Ilovani ochish” orqali xabarlar, suhbatlar, grafiklar va ranglarni ko‘ring.

6 · Tariflar
Oddiy — kuniga 30 xabar, 3 rasm, 7 kunlik arxiv va 3 dizayn.
💎 Premium — kuniga 200 xabar, 30 rasm, 90 kunlik arxiv, 38 dizayn va /nom orqali shaxsiy nom. Masalan, aziz_01. Nom bir marta tanlanadi. Eski havola ham, nom ham Premium tugagach ishlaydi. Hech bir tarif yuboruvchini ko‘rsatmaydi.

/premium — joriy narxlar, muddat, promokod va do‘st taklif qilish. Taklif orqali yangi hisob ochilsa, bonusga hisoblanadi. Stars to‘lovi bir martalik. /paysupport — to‘lov bo‘yicha adminga yozish.

/menu — bosh menyu · /help — shu xarita`,
      menu,
    );
  };
  bot.help(guide);
  bot.action("help", guide);
  async function choose(ctx) {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const p = await post("/plan", { actor });
    if (p.alias) return account(ctx, "link");
    if (!p.premium) return premium(ctx);
    sessions.set(actor, { alias: true, until: Date.now() + 300000 });
    return ctx.reply(
      "🔗 Havolangizga nom bering\nMasalan, aziz_01 → " +
        personalLink(name, "aziz_01") +
        "\n\n4–18 belgi. Lotin harfi bilan boshlang. Raqam va _ ham mumkin. Nom hammaga ko‘rinadi. Bekor qilish /cancel",
    );
  }
  bot.command("nom", choose);
  bot.action("alias", choose);
  bot.action(/^savealias:([a-z][a-z0-9_]{3,17})$/, async (ctx) => {
    sessions.delete(ctx.state.actor);
    await post("/alias", { actor: ctx.state.actor, alias: ctx.match[1] });
    return account(ctx, "link");
  });
  bot.command("qr", (ctx) => account(ctx, "qr"));
  bot.action(/^(link|stats|share|qr)$/, (ctx) => account(ctx, ctx.match[1]));
  bot.action("about", (ctx) => ctx.reply(about, menu));
  bot.action(/^react:([a-f0-9]{24}):([0-4])$/, async (ctx) => {
    const emoji = reactions[Number(ctx.match[2])];
    const { chat, preview } = await post("/reaction", {
      actor: ctx.state.actor,
      id: ctx.match[1],
      emoji,
    });
    await ctx.telegram.sendMessage(
      chat,
      emoji + " Xabaringizga munosabat bildirildi.\n\n«" + preview + "»",
      { protect_content: true, link_preview_options: { is_disabled: true } },
    );
    return ctx.reply(emoji + " Munosabatingiz yuborildi.");
  });
  bot.action(/^reply:([a-f0-9]{24})$/, (ctx) => {
    sessions.set(ctx.state.actor, {
      id: ctx.match[1],
      until: Date.now() + 600000,
    });
    return ctx.reply(
      "↩️ Anonim javobingizni yozing. Shaxsiy ma’lumot kiritmang. Bekor qilish uchun /cancel ni bosing.",
    );
  });
  bot.action(/^report:([a-f0-9]{24})$/, (ctx) =>
    ctx.reply(
      "Shikoyat sababini tanlang:",
      keyboard(
        [
          ["Spam", "spam"],
          ["Haqorat", "abuse"],
          ["Boshqa", "other"],
        ].map(([label, key]) => [button(label, key + ":" + ctx.match[1])]),
      ),
    ),
  );
  bot.action(/^(spam|abuse|other):([a-f0-9]{24})$/, async (ctx) => {
    await post("/report", {
      actor: ctx.state.actor,
      id: ctx.match[2],
      reason: ctx.match[1],
    });
    return ctx.reply("Shikoyatingiz qabul qilindi.");
  });
  bot.on("message", async (ctx) => {
    const actor = ctx.state.actor,
      session = sessions.get(actor);
    if (!session || session.until < Date.now())
      return ctx.reply(help + "\n🗺 /help — bot xaritasi", menu);
    if (session.alias) {
      const value = ctx.message.text?.trim().toLowerCase() || "";
      if (!/^[a-z][a-z0-9_]{3,17}$/.test(value))
        return ctx.reply(
          "Nom 4–18 belgidan iborat bo‘lsin. Masalan, aziz_01. Qayta yozing yoki /cancel bosing.",
        );
      sessions.delete(actor);
      return ctx.reply(
        personalLink(name, value) +
          "\n\nNom faqat bir marta tanlanadi. Premium tugasa ham ishlaydi. Tasdiqlaysizmi?",
        keyboard([
          [
            button("✅ Tasdiqlash", "savealias:" + value),
            button("Boshqa nom", "alias"),
          ],
          [button("Bekor qilish", "home")],
        ]),
      );
    }
    const photo =
      !session.ticket && !session.promo && ctx.message.photo?.at(-1);
    if (ctx.message.media_group_id)
      return ctx.reply("Albom o‘rniga bitta rasm yuboring.");
    const content = photo
      ? ctx.message.caption?.trim() || "📷 Rasm"
      : ctx.message.text?.trim();
    if (!content || content.startsWith("/") || ctx.message.forward_origin)
      return ctx.reply(
        "Xabarni o‘zingiz yozing. Fayl yoki yo‘naltirilgan xabar qabul qilinmaydi.",
      );
    sessions.delete(actor);
    let msg;
    if (session.ticket) {
      await post("/support", { actor, question: content });
      return ctx.reply(
        "Murojaat adminga yuborildi. Javobni /paysupport orqali tekshiring.",
        menu,
      );
    }
    if (session.promo) {
      const result = await post("/promo", { actor, code: content });
      return ctx.reply(
        "✅ Premium " + localDate(result.until) + " gacha faol (Toshkent).",
        menu,
      );
    }
    let image, photoId;
    if (photo) {
      try {
        image = await receivePhoto(ctx, photo);
      } catch {
        if (!sessions.has(actor)) sessions.set(actor, session);
        return ctx.reply(
          "Rasmni ochib bo‘lmadi. 5 MB gacha bo‘lgan surat yuboring.",
        );
      }
    }
    try {
      const body = {
        actor,
        content,
        ...(photo
          ? {
              photo: true,
              digest: createHash("sha256").update(image.source).digest("hex"),
            }
          : {}),
      };
      msg = session.id
        ? await post("/reply", { ...body, id: session.id })
        : await post("/messages", { ...body, code: session.code });
    } catch (e) {
      if (e.response?.data?.error !== "expired" && !sessions.has(actor))
        sessions.set(actor, session);
      throw e;
    }
    try {
      const caption =
        (session.id
          ? "↩️ Anonim javob!\n\n"
          : msg.question
            ? "💬 " + msg.question + "\n\nAnonim javob:\n"
            : "📨 Yangi anonim xabar oldingiz!\n\n") + msg.content;
      const options = {
        ...keyboard([
          reactions.map((emoji, i) =>
            button(emoji, "react:" + msg.id + ":" + i),
          ),
          [button("↩️ Javob berish", "reply:" + msg.id)],
          ...(session.id ? [] : [[button("🎨 Stories", "styles:" + msg.id)]]),
          [button("🚩 Shikoyat qilish", "report:" + msg.id)],
        ]),
        protect_content: true,
        link_preview_options: { is_disabled: true },
      };
      if (image) {
        const sent = await ctx.telegram.sendPhoto(
          msg.chat,
          { source: image.source, filename: "photo.jpg" },
          { ...options, caption, has_spoiler: true },
        );
        photoId = sent.photo.at(-1).file_id;
      } else await ctx.telegram.sendMessage(msg.chat, caption, options);
    } catch {
      await post("/delivery", { id: msg.id, ok: false }).catch(() => {});
      return ctx.reply("Yetkazib berishni tasdiqlab bo‘lmadi.", menu);
    }
    for (let n = 0; n < 3; n++) {
      try {
        await post("/delivery", {
          id: msg.id,
          ok: true,
          photoId,
          thumbnail: image?.thumbnail,
        });
        break;
      } catch {
        if (n === 2) console.error("Delivery acknowledgement failed");
      }
    }
    return ctx.reply(
      "✅ Xabaringiz yetkazildi!\n\nSiz ham anonim xabar olmoqchimisiz? Shaxsiy havolangizni oling.",
      keyboard([
        [
          button(
            "🔗 Shaxsiy havolamni olish",
            /^st_[A-Za-z0-9_-]{22}$/.test(session.code)
              ? "fromstory:" + session.code.slice(3)
              : "link",
          ),
        ],
        [button("🏠 Asosiy menyu", "home")],
      ]),
    );
  });
  bot.catch(async (e, ctx) => {
    if (ctx.message?.successful_payment)
      throw Error("Payment processing failed");
    await ctx
      .reply(
        errors[e.response?.data?.error] ||
          "Xatolik yuz berdi. Keyinroq urinib ko‘ring.",
      )
      .catch(() => {});
  });
  return bot;
}
