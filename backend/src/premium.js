import { z } from "zod";
import mongoose from "mongoose";
import { User, Promo } from "./models.js";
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
  bot.post("/plan", async (req, res) => {
    const data = parse({ actor }, req.body);
    const { user, cfg } = await available(data.actor);
    check(user, 404, "register");
    res.json({
      ...plan(user),
      invites: user.invites,
      rewards,
      code: user.referralCode,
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
