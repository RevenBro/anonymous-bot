import { Router } from "express";
import { timingSafeEqual, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { User, Message, Report, settings } from "./models.js";
import { parse, id, check } from "./http.js";
import { inspect, limit } from "./limits.js";
const code = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
const actor = z.string().regex(/^[1-9][0-9]{0,15}$/);
const bot = Router();
bot.use((req, res, next) => {
  const a = Buffer.from(req.get("authorization") || ""),
    b = Buffer.from("Bearer " + process.env.BOT_API_KEY);
  check(
    process.env.BOT_API_KEY && a.length === b.length && timingSafeEqual(a, b),
    401,
  );
  next();
});
async function available(who) {
  limit("all" + who, 25, 30);
  const [cfg, user] = await Promise.all([
    settings(),
    User.findOne({ telegramId: who }),
  ]);
  check(cfg.enabled && !cfg.maintenance, 503, "offline");
  check(!user?.isBlocked, 403, "blocked");
  return { cfg, user };
}
bot.post("/account", async (req, res) => {
  const {
    actor: who,
    username,
    firstName,
  } = parse(
    {
      actor,
      username: z.string().max(64).optional(),
      firstName: z.string().max(256),
    },
    req.body,
  );
  const { cfg } = await available(who);
  const owner = await User.findOneAndUpdate(
    { telegramId: who },
    {
      $set: { username: username || "", firstName },
      $setOnInsert: { referralCode: randomBytes(16).toString("base64url") },
    },
    { upsert: true, returnDocument: "after" },
  );
  check(!owner.isBlocked, 403, "blocked");
  res.json({
    code: owner.referralCode,
    welcome: cfg.welcome,
    received: await Message.countDocuments({
      recipientId: owner._id,
      delivered: true,
    }),
  });
});
async function resolve(who, ref) {
  const { cfg, user } = await available(who);
  const owner = await User.findOne({
    referralCode: ref,
    isBlocked: false,
  }).select("+telegramId");
  check(owner, 404, "missing");
  check(!owner.equals(user), 400, "self");
  return { owner, cfg };
}
bot.post("/open", async (req, res) => {
  const data = parse({ actor, code }, req.body);
  const { cfg } = await resolve(data.actor, data.code);
  res.json({ welcome: cfg.welcome, maxLength: cfg.maxLength });
});
// Never persist the return address, even if the visitor owns another link.
const routes = new Map();
setInterval(() => {
  for (const [key, r] of routes) if (r.until < Date.now()) routes.delete(key);
}, 60000).unref();
function routeFor(key, who) {
  const r = routes.get(key);
  check(r && r.to === who && r.until > Date.now(), 404, "expired");
  return r;
}
bot.post("/archive", async (req, res) => {
  const data = parse({ actor, before: id.optional() }, req.body);
  const { user } = await available(data.actor);
  if (!user) return res.json({ items: [] });
  const rows = await Message.find({
    recipientId: user._id,
    delivered: true,
    createdAt: { $gte: new Date(Date.now() - 7 * 86400000) },
    ...(data.before ? { _id: { $lt: data.before } } : {}),
  })
    .select("content createdAt isReported")
    .sort({ _id: -1 })
    .limit(4)
    .lean();
  res.json({ items: rows.slice(0, 3), more: rows.length > 3 });
});
bot.post("/reaction", async (req, res) => {
  const data = parse(
    { actor, id, emoji: z.enum(["❤️", "😂", "👍", "😮", "😢"]) },
    req.body,
  );
  const r = routeFor(data.id, data.actor);
  await available(data.actor);
  limit("react" + data.actor, 10, 60);
  const message = await Message.findOne({
    _id: data.id,
    delivered: true,
    isReported: false,
  }).select("content");
  check(
    message && !(await User.exists({ telegramId: r.from, isBlocked: true })),
    404,
    "expired",
  );
  check(!r.reacted, 409, "reacted");
  r.reacted = true;
  res.json({ chat: r.from, preview: message.content.slice(0, 90) });
});
bot.post("/reply", async (req, res) => {
  const data = parse(
    { actor, id, content: z.string().trim().min(1).max(4096) },
    req.body,
  );
  const r = routeFor(data.id, data.actor);
  const { cfg } = await available(data.actor);
  check(
    !r.used &&
      (await Message.exists({
        _id: data.id,
        delivered: true,
        isReported: false,
      })),
    404,
    "expired",
  );
  check(
    !(await User.exists({ telegramId: r.from, isBlocked: true })),
    403,
    "missing",
  );
  const flags = inspect(data.actor, data.content, cfg);
  check(!r.used, 404, "expired");
  r.used = true;
  const msg = await Message.create({
    content: data.content,
    flags,
    expiresAt: new Date(Date.now() + 3600000),
  });
  routes.set(msg.id, {
    to: r.from,
    from: data.actor,
    until: Date.now() + 86400000,
  });
  res.json({ id: msg.id, chat: r.from, content: data.content });
});
bot.post("/messages", async (req, res) => {
  const data = parse(
    { actor, code, content: z.string().trim().min(1).max(4096) },
    req.body,
  );
  const { owner, cfg } = await resolve(data.actor, data.code);
  const flags = inspect(data.actor, data.content, cfg);
  const message = await Message.create({
    recipientId: owner._id,
    content: data.content,
    flags,
    expiresAt: new Date(Date.now() + 3600000),
  });
  routes.set(message.id, {
    to: owner.telegramId,
    from: data.actor,
    until: Date.now() + 86400000,
  });
  res.json({
    id: message.id,
    chat: owner.telegramId,
    content: message.content,
  });
});
bot.post("/delivery", async (req, res) => {
  const data = parse({ id, ok: z.boolean() }, req.body);
  if (data.ok)
    await Message.updateOne(
      { _id: data.id },
      { $set: { delivered: true }, $unset: { expiresAt: 1 } },
    );
  else {
    routes.delete(data.id);
    await Message.deleteOne({ _id: data.id, delivered: false });
  }
  res.sendStatus(204);
});
bot.post("/report", async (req, res) => {
  const data = parse(
    { actor, id, reason: z.enum(["spam", "abuse", "other"]) },
    req.body,
  );
  limit("reports" + data.actor, 15, 60);
  const owner = await User.findOne({ telegramId: data.actor });
  await mongoose.connection.transaction(async (session) => {
    const message = await Message.findOne({
      _id: data.id,
      delivered: true,
    }).session(session);
    check(message, 404, "missing");
    if (message.recipientId)
      check(owner && message.recipientId.equals(owner._id), 404, "missing");
    else routeFor(data.id, data.actor);
    if (message.isReported) return;
    message.isReported = true;
    await message.save({ session });
    await Report.create(
      [{ messageId: message._id, reason: data.reason, status: "pending" }],
      { session },
    );
  });
  res.sendStatus(204);
});
export default bot;
