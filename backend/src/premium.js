import { z } from "zod";
import mongoose from "mongoose";
import { User, Promo, Order, Ticket, Tariffs } from "./models.js";
import { parse, check, id } from "./http.js";
import { limit } from "./limits.js";
const day = 86400000;
const promoCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{4,32}$/);
const duration = z.number().int().min(1).max(365);
export const rewards = { 3: 1, 5: 3, 10: 7, 25: 15, 50: 30 };
const defaults = { 7: 20, 30: 65, 90: 175, 180: 310, 365: 530 };
const priceSchema = Object.fromEntries(
  Object.keys(defaults).map((k) => [k, z.number().int().min(1).max(10000)]),
);
async function currentPrices() {
  const tariff = await Tariffs.findById("stars").lean();
  return { ...defaults, ...tariff?.prices };
}
export function plan(user) {
  const premium = user?.premiumUntil > Date.now();
  return {
    premium,
    until: premium ? user.premiumUntil : null,
    daily: premium ? 200 : 30,
    archive: premium ? 90 : 7,
    length: premium ? 3500 : 500,
  };
}
export async function extend(user, days, session) {
  user.premiumUntil = days
    ? new Date(
        Math.max(Date.now(), user.premiumUntil?.getTime() || 0) + days * day,
      )
    : null;
  await user.save({ session });
  return user;
}
export function membership(bot, actor, available) {
  bot.post("/invoice", async (req, res) => {
    const prices = await currentPrices();
    const data = parse({ actor, days: duration }, req.body);
    const { user } = await available(data.actor);
    check(user && prices[data.days], 400, "register");
    limit("invoice" + data.actor, 6, 600);
    const order = await Order.create({
      account: user._id,
      days: data.days,
      stars: prices[data.days],
      expiresAt: new Date(Date.now() + 86400000),
    });
    res.json({ payload: order.id, days: order.days, stars: order.stars });
  });
  const receipt = {
    actor,
    payload: id,
    currency: z.literal("XTR"),
    amount: z.number().int().positive(),
  };
  bot.post("/checkout", async (req, res) => {
    const d = parse(
      { ...receipt, query: z.string().min(1).max(256) },
      req.body,
    );
    const { user } = await available(d.actor);
    check(user, 403);
    const order = await Order.findOneAndUpdate(
      {
        _id: d.payload,
        account: user._id,
        stars: d.amount,
        paidAt: null,
        createdAt: { $gt: new Date(Date.now() - 900000) },
        $or: [{ checkout: null }, { checkout: d.query }],
      },
      { $set: { checkout: d.query }, $unset: { expiresAt: 1 } },
    );
    check(order, 400);
    res.sendStatus(204);
  });
  // Always settle an accepted payment, including after maintenance starts.
  bot.post("/paid", async (req, res) => {
    const d = parse(
      { ...receipt, charge: z.string().min(1).max(512) },
      req.body,
    );
    const result = await mongoose.connection.transaction(async (session) => {
      const user = await User.findOne({ telegramId: d.actor }).session(session);
      check(user, 404);
      const order = await Order.findOne({
        _id: d.payload,
        account: user._id,
        stars: d.amount,
        checkout: { $exists: true },
      }).session(session);
      check(order, 400);
      if (order.paidAt) {
        check(order.charge === d.charge, 409);
        return { duplicate: true };
      }
      order.charge = d.charge;
      order.paidAt = new Date();
      await order.save({ session });
      await extend(user, order.days, session);
      return { until: user.premiumUntil };
    });
    res.json(result);
  });
  bot.post("/support", async (req, res) => {
    const d = parse(
      { actor, question: z.string().trim().min(1).max(800).optional() },
      req.body,
    );
    limit("support" + d.actor, 12, 600);
    const user = await User.findOne({ telegramId: d.actor });
    check(user, 404, "register");
    if (d.question) {
      limit("ticket" + d.actor, 3, 86400);
      await Ticket.create({ account: user._id, question: d.question });
    }
    res.json(
      await Ticket.find({ account: user._id })
        .sort({ _id: -1 })
        .limit(5)
        .select("question answer"),
    );
  });
  bot.post("/plan", async (req, res) => {
    const data = parse({ actor }, req.body);
    const { user, cfg } = await available(data.actor);
    check(user, 404, "register");
    res.json({
      ...plan(user),
      prices: await currentPrices(),
      invites: user.invites,
      storyOpens: user.storyOpens,
      storySignups: user.storySignups,
      rewards,
      code: user.referralCode,
      alias: user.alias,
      maxLength: cfg.maxLength,
    });
  });
  bot.post("/promo", async (req, res) => {
    const data = parse({ actor, code: promoCode }, req.body);
    limit("promo" + data.actor, 5, 600);
    const { user } = await available(data.actor);
    check(user, 404, "register");
    const result = await mongoose.connection.transaction(async (session) => {
      const promo = await Promo.findOneAndUpdate(
        {
          code: data.code,
          active: true,
          remaining: { $gt: 0 },
          expiresAt: { $gt: new Date() },
          used: { $ne: user._id },
        },
        { $inc: { remaining: -1 }, $push: { used: user._id } },
        { session },
      );
      check(promo, 400, "promo");
      const account = await User.findById(user._id).session(session);
      return plan(await extend(account, promo.days, session));
    });
    res.json(result);
  });
}
export function adminPlans(router, owner, change) {
  router.patch("/prices", owner, async (req, res) => {
    const prices = parse(priceSchema, req.body);
    await change(req, "Premium prices updated", "XTR", (s) =>
      Tariffs.findByIdAndUpdate(
        "stars",
        { $set: { prices } },
        { session: s, upsert: true, returnDocument: "after" },
      ),
    );
    res.sendStatus(204);
  });
  router.get("/billing", owner, async (req, res) => {
    const [prices, summary, tickets, orders] = await Promise.all([
      currentPrices(),
      Order.aggregate([
        { $match: { paidAt: { $exists: true } } },
        {
          $group: { _id: null, total: { $sum: "$stars" }, count: { $sum: 1 } },
        },
      ]),
      Ticket.find().sort({ answer: 1, _id: -1 }).limit(100),
      Order.find({ paidAt: { $exists: true } })
        .select("paidAt days stars account")
        .sort({ paidAt: -1 })
        .limit(100),
    ]);
    res.json({
      tickets,
      orders,
      prices,
      total: summary[0]?.total || 0,
      count: summary[0]?.count || 0,
    });
  });
  router.get("/stars", owner, async (req, res) => {
    const telegram = req.app.locals.telegram;
    check(telegram, 503, "Balance unavailable");
    const balance = await telegram
      .callApi("getMyStarBalance", {})
      .catch(() => null);
    check(balance, 503, "Balance unavailable");
    res.json({ amount: balance.amount + (balance.nanostar_amount || 0) / 1e9 });
  });
  router.patch("/tickets/:id", owner, async (req, res) => {
    const target = id.parse(req.params.id);
    const { answer } = parse(
      { answer: z.string().trim().min(1).max(800) },
      req.body,
    );
    await change(req, "Payment support answered", target, (s) =>
      Ticket.findByIdAndUpdate(target, { answer }, { session: s }),
    );
    res.sendStatus(204);
  });
  router.patch("/users/:id/premium", owner, async (req, res) => {
    const target = id.parse(req.params.id);
    const { days } = parse(
      { days: z.union([z.literal(0), duration]) },
      req.body,
    );
    await change(
      req,
      days ? "Premium +" + days + " days" : "Premium revoked",
      target,
      async (session) => {
        const user = await User.findById(target).session(session);
        check(user, 404, "Not found");
        return extend(user, days, session);
      },
    );
    res.sendStatus(204);
  });
  router.get("/promos", owner, async (req, res) =>
    res.json(await Promo.find().select("-used").sort({ _id: -1 }).limit(100)),
  );
  router.post("/promos", owner, async (req, res) => {
    const data = parse(
      {
        code: promoCode,
        days: duration,
        remaining: z.number().int().positive().max(10000),
        validDays: duration,
      },
      req.body,
    );
    const { validDays, ...fields } = data;
    await change(req, "Promo created", data.code, (s) =>
      Promo.create(
        [{ ...fields, expiresAt: new Date(Date.now() + validDays * day) }],
        { session: s },
      ),
    );
    res.sendStatus(201);
  });
  router.delete("/promos/:id", owner, async (req, res) => {
    const target = id.parse(req.params.id);
    await change(req, "Promo disabled", target, (s) =>
      Promo.findByIdAndUpdate(target, { active: false }, { session: s }),
    );
    res.sendStatus(204);
  });
}
