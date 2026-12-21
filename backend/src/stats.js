import { User, Message, Audit } from "./models.js";
export async function overview(req, res) {
  const now = new Date();
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const week = new Date(+day - ((day.getUTCDay() + 6) % 7) * 86400000);
  const month = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth()));
  const delivered = { delivered: true };
  const since = (createdAt) =>
    Message.countDocuments({ ...delivered, createdAt: { $gte: createdAt } });
  const series = (model, monthly) =>
    model.aggregate([
      {
        $match: {
          ...(model === Message ? delivered : {}),
          createdAt: {
            $gte: monthly
              ? new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - 11))
              : new Date(+day - 29 * 86400000),
          },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              date: "$createdAt",
              format: monthly ? "%Y-%m" : "%Y-%m-%d",
            },
          },
          count: { $sum: 1 },
        },
      },
    ]);
  const [
    users,
    messages,
    today,
    thisWeek,
    thisMonth,
    active,
    blocked,
    reported,
    pending,
    daily,
    joins,
    monthly,
    monthlyJoins,
    recent,
  ] = await Promise.all([
    User.countDocuments(),
    Message.countDocuments(delivered),
    since(day),
    since(week),
    since(month),
    Message.aggregate([
      {
        $match: {
          ...delivered,
          createdAt: { $gte: new Date(Date.now() - 30 * 86400000) },
        },
      },
      { $match: {recipientId:{$exists:true}} },
      { $group: { _id: "$recipientId" } },
      { $count: "total" },
    ]),
    User.countDocuments({ isBlocked: true }),
    Message.countDocuments({ isReported: true }),
    Message.countDocuments({ isReported: true, moderationStatus: "pending" }),
    series(Message, false),
    series(User, false),
    series(Message, true),
    series(User, true),
    Audit.find().sort({ _id: -1 }).limit(6),
  ]);
  res.json({
    users,
    messages,
    today,
    thisWeek,
    thisMonth,
    active: active[0]?.total || 0,
    blocked,
    reported,
    pending,
    daily,
    joins,
    monthly,
    monthlyJoins,
    recent,
    day,
  });
}
