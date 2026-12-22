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
  [button("💎 Premium", "premium"), button("🎁 Taklif qilish", "invite")],
  [button("🎟 Promokod", "promo")],
  [button("✨ Kun savoli", "daily:0")],
  [button("💬 Suhbatlar", "chats"), button("📥 Arxiv", "archive")],
  [button("🔗 Havolam", "link"), button("🔳 QR-kod", "qr")],
  [button("📤 Havolani ulashish", "share"), button("📊 Statistikam", "stats")],
  [button("ℹ️ Bot haqida", "about"), button("❓ Yordam", "help")],
]);
const help =
  "Shaxsiy havola olish uchun /start ni bosing. Xabar yuborish uchun do‘stingiz havolasini oching va matn kiriting. Bekor qilish uchun /cancel ni bosing.";
const about =
  "Bot yuboruvchining profilini ko‘rsatmaydi. Shaxsiy ma’lumot yozmang. Shikoyat qilingan xabarlarni moderatorlar o‘qishi mumkin.";
const errors = {
  premium: "Bu dizayn Premium uchun. Tariflarni ko‘rish: /premium",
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
  async function account(ctx, action, invite) {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const data = await post("/account", {
      actor,
      firstName: ctx.from.first_name,
      invite,
      username: ctx.from.username,
    });
    const link = personalLink(name, data.code);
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
      return ctx.reply("📊 Qabul qilingan xabarlar: " + data.received, menu);
    return ctx.reply(
      data.welcome + "\n\n🔗 Shaxsiy havolangiz:\n" + link,
      menu,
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
    return ctx.reply("🏠 Asosiy menyu\nKerakli bo‘limni tanlang.", menu);
  }
  bot.command("menu", home);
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
        (p.premium ? 33 : 3) +
        " dizayn\n\n💎 Premium bilan kuniga 200 ta xabar, 30 ta rasm, 90 kunlik arxiv va 30 ta qo‘shimcha Stories dizayni. Anonimlik ikkala tarifda ham saqlanadi.",
      keyboard([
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
  bot.help((ctx) =>
    ctx.reply(
      help +
        "\n/menu — asosiy menyu. /premium — tariflar. /qr — shaxsiy QR-kod. Havolangizga kelgan xabar ostidagi 🎨 Stories tugmasi orqali kartochka yarating. Eski xabarlar uchun arxivni oching. Oddiy arxiv 7 kun, Premium arxiv 90 kun.",
      menu,
    ),
  );
  bot.command("qr", (ctx) => account(ctx, "qr"));
  bot.action(/^(link|stats|share|qr)$/, (ctx) => account(ctx, ctx.match[1]));
  bot.action(/^(help|about)$/, (ctx) =>
    ctx.reply(ctx.match[1] === "help" ? help : about, menu),
  );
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
    if (!session || session.until < Date.now()) return ctx.reply(help, menu);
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
        [button("🔗 Shaxsiy havolamni olish", "link")],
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
