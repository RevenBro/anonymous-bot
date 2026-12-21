import { Markup } from "telegraf";
const button = Markup.button.callback;
const keyboard = Markup.inlineKeyboard;
const terms =
  "Premium bir martalik to‘lov bilan faollashadi. Avtomatik uzaymaydi. Yangi muddat faol tarifingiz tugagan kundan boshlanadi. Xabar limitlari va spamdan himoya amal qiladi. To‘lov yoki mablag‘ni qaytarish masalasida /paysupport orqali adminga yozing.";
const receipt = (ctx, p) => ({
  actor: String(ctx.from.id),
  payload: p.invoice_payload,
  currency: p.currency,
  amount: p.total_amount,
});
export function payments(bot, post, sessions) {
  bot.on("pre_checkout_query", async (ctx) => {
    const q = ctx.preCheckoutQuery;
    try {
      await post("/checkout", { ...receipt(ctx, q), query: q.id });
    } catch {
      return ctx.answerPreCheckoutQuery(
        false,
        "Hisobni tekshirib bo‘lmadi. /premium orqali qayta urinib ko‘ring.",
      );
    }
    return ctx.answerPreCheckoutQuery(true);
  });
  bot.use(async (ctx, next) => {
    const payment = ctx.message?.successful_payment;
    if (!payment) return next();
    sessions.delete(String(ctx.from.id));
    const result = await post("/paid", {
      ...receipt(ctx, payment),
      charge: payment.telegram_payment_charge_id,
    });
    if (!result.duplicate)
      await ctx
        .reply(
          "✅ To‘lov qabul qilindi. Premium faollashdi. Muddatni ko‘rish: /premium. Yordam: /paysupport",
        )
        .catch(() => {});
  });
}
export function purchases(bot, post, sessions) {
  bot.command("terms", (ctx) => ctx.reply(terms));
  bot.action(/^buy:(7|30|90|180|365)$/, (ctx) => {
    sessions.delete(ctx.state.actor);
    return ctx.reply(
      ctx.match[1] + " kunlik Premium\n\n" + terms,
      keyboard([
        [button("Roziman, hisobni ko‘rsatish", "invoice:" + ctx.match[1])],
        [button("Bekor qilish", "home")],
      ]),
    );
  });
  bot.action(/^invoice:(7|30|90|180|365)$/, async (ctx) => {
    const p = await post("/invoice", {
      actor: ctx.state.actor,
      days: Number(ctx.match[1]),
    });
    return ctx.telegram.sendInvoice(ctx.chat.id, {
      title: "Premium · " + p.days + " kun",
      description:
        "Kuniga 200 ta xabar va 90 kunlik arxiv. Bir martalik to‘lov.",
      payload: p.payload,
      provider_token: "",
      currency: "XTR",
      prices: [{ label: "Premium", amount: p.stars }],
      start_parameter: "premium",
    });
  });
  async function support(ctx) {
    sessions.delete(ctx.state.actor);
    const rows = await post("/support", { actor: ctx.state.actor });
    for (const t of rows)
      await ctx.reply(
        "• " + t.question + "\n\n" + (t.answer || "Javob kutilmoqda"),
        { protect_content: true, link_preview_options: { is_disabled: true } },
      );
    return ctx.reply(
      "To‘lovlar bo‘yicha yordam. So‘nggi 5 ta murojaat javoblarini ko‘rish uchun /paysupport ni bosing.",
      keyboard([
        [button("Adminga yozish", "ticket")],
        [button("Menyu", "home")],
      ]),
    );
  }
  bot.command("paysupport", support);
  bot.action("support", support);
  bot.action("ticket", (ctx) => {
    sessions.set(ctx.state.actor, { ticket: true, until: Date.now() + 300000 });
    return ctx.reply(
      "To‘lov bo‘yicha savolingizni yozing (800 belgigacha). Admin hisobingizni va murojaatni ko‘radi. Parol va karta ma’lumotlarini yubormang. Bekor qilish: /cancel",
    );
  });
}
