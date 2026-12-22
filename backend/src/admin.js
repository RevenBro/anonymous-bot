import { Router } from "express";
import { adminPlans } from "./premium.js";
import mongoose from "mongoose";
import { z } from "zod";
import { User, Message, Report, Audit, Settings, settings } from "./models.js";
import { overview } from "./stats.js";
import { parse, id, check } from "./http.js";
export const owner = (req, res, next) => {
  check(req.admin.role === "owner", 403, "Owner required");
  next();
};
export async function change(req, action, target, fn) {
  return mongoose.connection.transaction(async (session) => {
    const result = await fn(session);
    check(result, 404, "Not found");
    await Audit.create([{ actor: req.admin.username, action, target }], {
      session,
    });
    return result;
  });
}
const router = Router();
adminPlans(router, owner, change);
const paging = {
  page: z.coerce.number().int().positive().max(1000000).default(1),
};
const filters = { ...paging, date: z.iso.date().optional() };
function dateFilter(date) {
  return date
    ? {
        createdAt: {
          $gte: new Date(date),
          $lt: new Date(Date.parse(date) + 86400000),
        },
      }
    : {};
}
async function list(model, filter, page, fields = "") {
  const [items, total] = await Promise.all([
    model
      .find(filter)
      .select(fields)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 15)
      .limit(15)
      .lean(),
    model.countDocuments(filter),
  ]);
  return { items, total, page };
}
const userFields =
  "username firstName createdAt isBlocked premiumUntil invites";
async function received(items) {
  const rows = await Message.aggregate([
    {
      $match: {
        recipientId: { $in: items.map((u) => u._id) },
        delivered: true,
      },
    },
    { $group: { _id: "$recipientId", n: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((r) => [String(r._id), r.n]));
  return items.map((u) => ({ ...u, received: counts.get(String(u._id)) || 0 }));
}
router.get(["/dashboard", "/messages/stats"], overview);
router.get("/users", async (req, res) => {
  const { page, date, q } = parse(
    { ...filters, q: z.string().trim().max(64).optional() },
    req.query,
  );
  const filter = dateFilter(date);
  if (q) {
    const search = new RegExp(
      q.replace(/^@/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    filter.$or = [{ username: search }, { firstName: search }];
    if (id.safeParse(q).success) filter.$or.push({ _id: q });
  }
  const data = await list(User, filter, page, userFields);
  res.json({ ...data, items: await received(data.items) });
});
router.get(["/users/:id", "/users/:id/stats"], async (req, res) => {
  const u = await User.findById(id.parse(req.params.id))
    .select(userFields)
    .lean();
  check(u, 404, "Not found");
  res.json((await received([u]))[0]);
});
router.patch("/users/:id", async (req, res) => {
  const target = id.parse(req.params.id);
  const { isBlocked } = parse({ isBlocked: z.boolean() }, req.body);
  await change(
    req,
    isBlocked ? "User blocked" : "User unblocked",
    target,
    (s) => User.findByIdAndUpdate(target, { isBlocked }, { session: s }),
  );
  res.sendStatus(204);
});
const status = z.enum(["pending", "reviewed", "inappropriate"]);
router.get("/messages", async (req, res) => {
  const f = parse(
    {
      ...filters,
      recipient: id.optional(),
      status: status.optional(),
      flag: z.enum(["spam", "abuse"]).optional(),
    },
    req.query,
  );
  const filter = { isReported: true, delivered: true, ...dateFilter(f.date) };
  if (f.recipient) filter.recipientId = f.recipient;
  if (f.status) filter.moderationStatus = f.status;
  if (f.flag)
    filter.flags = f.flag === "spam" ? "Possible spam" : "Possible abuse";
  const data = await list(Message, filter, f.page);
  const reports = await Report.find({
    messageId: { $in: data.items.map((m) => m._id) },
  });
  for (const m of data.items)
    m.reason = reports.find((r) => r.messageId.equals(m._id))?.reason;
  res.json(data);
});
router.patch("/messages/:id", async (req, res) => {
  const target = id.parse(req.params.id);
  const moderationStatus = parse({ status }, req.body).status;
  await change(req, "Report " + moderationStatus, target, async (session) => {
    await Report.updateOne(
      { messageId: target },
      { status: moderationStatus },
      { session },
    );
    return Message.findOneAndUpdate(
      { _id: target, isReported: true },
      { moderationStatus },
      { session },
    );
  });
  res.sendStatus(204);
});
router.delete("/messages/:id", async (req, res) => {
  const target = id.parse(req.params.id);
  await change(req, "Message deleted", target, async (session) => {
    await Report.deleteOne({ messageId: target }, { session });
    return Message.findOneAndDelete(
      { _id: target, isReported: true },
      { session },
    );
  });
  res.sendStatus(204);
});
router.get("/logs", async (req, res) => {
  const { page, moderation } = parse(
    { ...paging, moderation: z.literal("1").optional() },
    req.query,
  );
  res.json(
    await list(
      Audit,
      moderation ? { action: /^(Report |Message |User )/ } : {},
      page,
    ),
  );
});
router.get("/settings", owner, async (req, res) => res.json(await settings()));
router.patch("/settings", owner, async (req, res) => {
  const data = parse(
    {
      enabled: z.boolean(),
      maintenance: z.boolean(),
      welcome: z.string().trim().min(1).max(800),
      maxLength: z.number().int().min(1).max(3500),
      intervalSeconds: z.number().int().min(2).max(86400),
      maxMessages: z.number().int().min(1).max(1000),
    },
    req.body,
  );
  await change(req, "Settings changed", "global", (s) =>
    Settings.findByIdAndUpdate("global", data, {
      session: s,
      upsert: true,
      returnDocument: "after",
    }),
  );
  res.sendStatus(204);
});
export default router;
