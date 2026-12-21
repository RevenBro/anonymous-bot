import { Telegraf, Markup } from "telegraf";
const button = Markup.button.callback;
const keyboard = Markup.inlineKeyboard;
const reactions = ["❤️", "😂", "👍", "😮", "😢"];
const menu = keyboard([
  [button("💬 Suhbatlar", "chats"), button("📥 Arxiv", "archive")],
  [button("🔗 Mening anonim havolam", "link")],
  [button("📤 Havolani ulashish", "share"), button("📊 Statistikam", "stats")],
  [button("ℹ️ Bot haqida", "about"), button("❓ Yordam", "help")],
]);
const help =
  "Shaxsiy havola olish uchun /start ni bosing. Xabar yuborish uchun do‘stingiz havolasini oching va matn kiriting. Bekor qilish uchun /cancel ni bosing.";
const about =
  "Bot yuboruvchining profilini ko‘rsatmaydi. Shaxsiy ma’lumot yozmang. Shikoyat qilingan xabarlarni moderatorlar o‘qishi mumkin.";
const errors = {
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
  async function account(ctx, action) {
    const actor = ctx.state.actor;
    sessions.delete(actor);
    const data = await post("/account", {
      actor,
      firstName: ctx.from.first_name,
      username: ctx.from.username,
    });
    const link = "https://t.me/" + name + "?start=" + data.code;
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
    if (!code) return account(ctx);
    const data = await post("/open", { actor, code });
    sessions.set(actor, { code, until: Date.now() + 600000 });
    return ctx.reply(
      data.welcome +
        "\n\nAnonim xabaringizni yozing (ko‘pi bilan " +
        data.maxLength +
        " belgi). Shaxsiy ma’lumot kiritmang.\nBekor qilish: /cancel",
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
    return ctx.reply(
      "💬 So‘nggi xabarlar\n\n" +
        items
          .map((m) => (m.mine ? "Siz" : "Anonim") + " › " + m.text)
          .join("\n\n"),
      {
        ...keyboard(rows),
        protect_content: true,
        link_preview_options: { is_disabled: true },
      },
    );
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
    const { items, more } = await post("/archive", {
      actor,
      before: ctx.match[1],
    });
    if (!items.length)
      return ctx.reply(
        "📥 So‘nggi 7 kunda havolangiz orqali xabar kelmagan.",
        menu,
      );
    for (const m of items) {
      const date = new Date(m.createdAt).toLocaleString("en-GB", {
        timeZone: "Asia/Tashkent",
        dateStyle: "short",
        timeStyle: "short",
      });
      await ctx.reply("📥 " + date + " · Toshkent\n\n" + m.content, {
        protect_content: true,
        link_preview_options: { is_disabled: true },
        ...keyboard(
          m.isReported
            ? []
            : [[button("🚩 Shikoyat qilish", "report:" + m._id)]],
        ),
      });
    }
    return ctx.reply(
      "Havolangizga kelgan xabarlar · oxirgi 7 kun",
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
        "\n/menu — asosiy menyu. Arxivda oxirgi 7 kun ichida havolangizga kelgan xabarlar ko‘rinadi.",
      menu,
    ),
  );
  bot.action(/^(link|stats|share)$/, (ctx) => account(ctx, ctx.match[1]));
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
    const content = ctx.message.text?.trim();
    if (!content || content.startsWith("/") || ctx.message.forward_origin)
      return ctx.reply("Faqat o‘zingiz yozgan matn yoki emoji yuboring.");
    sessions.delete(actor);
    let msg;
    try {
      msg = session.id
        ? await post("/reply", { actor, id: session.id, content })
        : await post("/messages", { actor, code: session.code, content });
    } catch (e) {
      if (e.response?.data?.error !== "expired" && !sessions.has(actor))
        sessions.set(actor, session);
      throw e;
    }
    try {
      await ctx.telegram.sendMessage(
        msg.chat,
        (session.id
          ? "↩️ Anonim javob!\n\n"
          : "📨 Yangi anonim xabar oldingiz!\n\n") + msg.content,
        {
          ...keyboard([
            reactions.map((emoji, i) =>
              button(emoji, "react:" + msg.id + ":" + i),
            ),
            [button("↩️ Javob berish", "reply:" + msg.id)],
            [button("🚩 Shikoyat qilish", "report:" + msg.id)],
          ]),
          protect_content: true,
          link_preview_options: { is_disabled: true },
        },
      );
    } catch {
      await post("/delivery", { id: msg.id, ok: false }).catch(() => {});
      return ctx.reply("Yetkazib berishni tasdiqlab bo‘lmadi.", menu);
    }
    for (let n = 0; n < 3; n++) {
      try {
        await post("/delivery", { id: msg.id, ok: true });
        break;
      } catch {
        if (n === 2) console.error("Delivery acknowledgement failed");
      }
    }
    return ctx.reply("✅ Xabaringiz yetkazildi!", menu);
  });
  bot.catch(async (e, ctx) => {
    await ctx
      .reply(
        errors[e.response?.data?.error] ||
          "Xatolik yuz berdi. Keyinroq urinib ko‘ring.",
      )
      .catch(() => {});
  });
  return bot;
}
