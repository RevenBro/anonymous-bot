import { Router } from "express";
import { timingSafeEqual, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { User, Message, Report, settings } from "./models.js";
import { parse, id, check } from "./http.js";
import { inspect, limit } from "./limits.js";
import { membership, extend, rewards, plan } from "./premium.js";
import { destination, decodeDestination, dailyQuestions } from "./questions.js";
const code = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
const actor = z.string().regex(/^[1-9][0-9]{0,15}$/);
const photo = z.boolean().optional();
const digest = z
  .string()
  .regex(/^[a-f0-9]{64}$/)
  .optional();
async function prepare(data, cfg, recipientId, route) {
  if (data.photo) check(data.content.length <= 900, 400, "length");
  check(Boolean(data.photo) === Boolean(data.digest));
  const { flags, rollback } = inspect(
    data.actor,
    data.content,
    cfg,
    data.digest,
  );
  if (route.previous) routes.get(route.previous).used = true;
  try {
    const message = await Message.create({
      recipientId,
      messageType: data.photo ? "photo" : "text",
      content: data.content,
      question: data.question,
      flags,
      expiresAt: new Date(Date.now() + 3600000),
    });
    routes.set(message.id, {
      ...route,
      from: data.actor,
      rollback,
      until: Date.now() + 86400000,
    });
    return {
      id: message.id,
      chat: route.to,
      content: data.content,
      question: data.question,
    };
  } catch (error) {
    rollback();
    const prior = routes.get(route.previous);
    if (prior) prior.used = false;
    throw error;
  }
}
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
  const tier = plan(user);
  return {
    cfg: {
      ...cfg,
      maxLength: Math.min(cfg.maxLength, tier.length),
      daily: tier.daily,
    },
    user,
  };
}
membership(bot, actor, available);
bot.post("/account", async (req, res) => {
  const {
    actor: who,
    username,
    firstName,
    invite,
    storySource,
  } = parse(
    {
      actor,
      username: z.string().max(64).optional(),
      firstName: z.string().max(256),
      invite: code.optional(),
      storySource: code.optional(),
    },
    req.body,
  );
  const { cfg } = await available(who);
  const owner = await mongoose.connection.transaction(async (session) => {
    const existing = await User.findOne({ telegramId: who }).session(session);
    if (!existing && storySource && !invite)
      await User.updateOne(
        { referralCode: storySource, isBlocked: false },
        { $inc: { storySignups: 1 } },
        { session },
      );
    if (!existing && invite) {
      const inviter = await User.findOne({
        referralCode: invite,
        isBlocked: false,
      }).session(session);
      check(inviter, 404, "missing");
      inviter.invites++;
      if (rewards[inviter.invites])
        await extend(inviter, rewards[inviter.invites], session);
      else await inviter.save({ session });
    }
    return User.findOneAndUpdate(
      { telegramId: who },
      {
        $set: { username: username || "", firstName },
        $setOnInsert: { referralCode: randomBytes(16).toString("base64url") },
      },
      { upsert: true, returnDocument: "after", session },
    );
  });
  check(!owner.isBlocked, 403, "blocked");
  res.json({
    code: owner.referralCode,
    alias: owner.alias,
    storyOpens: owner.storyOpens,
    storySignups: owner.storySignups,
    welcome: cfg.welcome,
    received: await Message.countDocuments({
      recipientId: owner._id,
      delivered: true,
    }),
  });
});
bot.post("/alias", async (req, res) => {
  const { actor: who, alias } = parse(
    { actor, alias: z.string().regex(/^[a-z][a-z0-9_]{3,17}$/) },
    req.body,
  );
  const { user } = await available(who);
  check(user, 404, "register");
  if (user.alias === alias) return res.json({ alias });
  check(plan(user).premium, 403, "premium");
  check(
    !/^(premium|admin|support|telegram|help|start|botfather|settings|official)$/.test(
      alias,
    ),
    409,
    "taken",
  );
  limit("alias" + who, 6, 600);
  // Never recycle a published name. Old links must never reach another inbox.
  try {
    const saved = await User.findOneAndUpdate(
      {
        _id: user._id,
        alias: { $exists: false },
        premiumUntil: { $gt: new Date() },
        isBlocked: false,
      },
      { $set: { alias } },
    );
    check(saved, 409, "assigned");
  } catch (e) {
    if (e.code === 11000) check(false, 409, "taken");
    throw e;
  }
  res.json({ alias });
});
async function resolve(who, ref) {
  const { cfg, user } = await available(who);
  const owner = await User.findOne({
    ...(ref.length === 22 ? { referralCode: ref } : { alias: ref }),
    isBlocked: false,
  }).select("+telegramId");
  check(owner, 404, "missing");
  check(!owner.equals(user), 400, "self");
  return { owner, cfg };
}
bot.post("/questions", async (req, res) => {
  const data = parse({ actor }, req.body);
  const { user } = await available(data.actor);
  check(user, 404, "register");
  res.json(dailyQuestions(user.referralCode));
});
bot.post("/open", async (req, res) => {
  const data = parse({ actor, code: destination }, req.body);
  const target = decodeDestination(data.code);
  const { cfg, owner } = await resolve(data.actor, target.code);
  if (target.story)
    await User.updateOne({ _id: owner._id }, { $inc: { storyOpens: 1 } });
  res.json({
    welcome: cfg.welcome,
    maxLength: cfg.maxLength,
    question: target.question,
  });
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
    createdAt: { $gte: new Date(Date.now() - plan(user).archive * 86400000) },
    ...(data.before ? { _id: { $lt: data.before } } : {}),
  })
    .select("content question createdAt isReported photoId")
    .sort({ _id: -1 })
    .limit(4)
    .lean();
  res.json({
    items: rows.slice(0, 3),
    more: rows.length > 3,
    days: plan(user).archive,
  });
});
bot.post("/story", async (req, res) => {
  const {
    actor: who,
    id: key,
    design,
  } = parse({ actor, id, design: z.number().int().min(0).max(37) }, req.body);
  const { user } = await available(who);
  check(user, 404, "missing");
  const tier = plan(user);
  check(design < 3 || tier.premium, 403, "premium");
  limit("story" + who, 12, 60);
  const msg = await Message.findOne({
    _id: key,
    recipientId: user._id,
    delivered: true,
    isReported: false,
    createdAt: { $gte: new Date(Date.now() - tier.archive * 86400000) },
  }).select("content messageType");
  check(msg, 404, "missing");
  check(
    msg.messageType !== "photo" || msg.content !== "📷 Rasm",
    400,
    "noCaption",
  );
  res.json({ text: msg.content, code: "st_" + user.referralCode });
});
function participant(key, who) {
  const r = routes.get(key);
  check(
    r &&
      (r.to === who || r.from === who) &&
      r.until > Date.now() &&
      !r.thread.closed,
    404,
    "expired",
  );
  return r;
}
bot.post("/chats", async (req, res) => {
  const data = parse({ actor, before: id.optional() }, req.body);
  await available(data.actor);
  const ids = [];
  for (const [key, r] of routes) {
    if (
      (r.to === data.actor || r.from === data.actor) &&
      r.thread.last === key &&
      !r.thread.closed &&
      r.until > Date.now()
    )
      ids.push(key);
  }
  const messages = await Message.find({
    _id: { $in: ids, ...(data.before ? { $lt: data.before } : {}) },
    delivered: true,
    isReported: false,
  })
    .sort({ _id: -1 })
    .limit(7)
    .select("content");
  res.json({
    items: messages.slice(0, 6).map((m) => ({
      id: m.id,
      preview: m.content.slice(0, 32),
      turn: routes.get(m.id)?.to === data.actor,
    })),
    more: messages.length > 6,
  });
});
bot.post("/thread", async (req, res) => {
  const data = parse({ actor, id, close: z.boolean().optional() }, req.body);
  const { thread } = participant(data.id, data.actor);
  if (data.close) {
    thread.closed = true;
    return res.sendStatus(204);
  }
  await available(data.actor);
  const last = thread.last;
  const messages = await Message.find({
    _id: { $in: thread.history },
    delivered: true,
    isReported: false,
  })
    .select("content")
    .sort({ _id: 1 });
  const items = messages
    .filter((m) => routes.has(m.id))
    .map((m) => ({
      mine: routes.get(m.id).from === data.actor,
      text: m.content,
    }));
  check(items.length && routes.has(last) && !thread.closed, 404, "expired");
  res.json({ items, last, turn: routes.get(last).to === data.actor });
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
  check(!r.thread.closed, 404, "expired");
  check(!r.reacted, 409, "reacted");
  r.reacted = true;
  res.json({ chat: r.from, preview: message.content.slice(0, 90) });
});
bot.post("/reply", async (req, res) => {
  const data = parse(
    { actor, id, photo, digest, content: z.string().trim().min(1).max(4096) },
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
  check(
    !r.used && !r.thread.closed && r.thread.last === data.id,
    404,
    "expired",
  );
  res.json(
    await prepare(data, cfg, undefined, {
      thread: r.thread,
      previous: data.id,
      to: r.from,
    }),
  );
});
bot.post("/messages", async (req, res) => {
  const data = parse(
    {
      actor,
      code: destination,
      photo,
      digest,
      content: z.string().trim().min(1).max(4096),
    },
    req.body,
  );
  const target = decodeDestination(data.code);
  const { owner, cfg } = await resolve(data.actor, target.code);
  data.question = target.question;
  res.json(
    await prepare(data, cfg, owner._id, {
      thread: { history: [] },
      to: owner.telegramId,
    }),
  );
});
bot.post("/delivery", async (req, res) => {
  const data = parse(
    {
      id,
      ok: z.boolean(),
      photoId: z.string().min(1).max(1024).optional(),
      thumbnail: z
        .string()
        .max(22000)
        .regex(/^\/9j\/[A-Za-z0-9+/=]+$/)
        .optional(),
    },
    req.body,
  );
  const route = routes.get(data.id);
  if (data.ok) {
    await Message.updateOne(
      { _id: data.id, delivered: false },
      {
        $set: {
          delivered: true,
          photoId: data.photoId,
          thumbnail: data.thumbnail,
        },
        $unset: { expiresAt: 1 },
      },
    );
    if (route && !route.confirmed) {
      route.confirmed = true;
      delete route.rollback;
      route.thread.last = data.id;
      route.thread.history.push(data.id);
      route.thread.history = route.thread.history.slice(-6);
    }
  } else if (!route?.confirmed) {
    route?.rollback?.();
    const previous = routes.get(route?.previous);
    if (previous) previous.used = false;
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
  const reported = routes.get(data.id);
  if (reported) reported.thread.closed = true;
  res.sendStatus(204);
});
export default bot;
