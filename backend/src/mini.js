import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { z } from "zod";
import { parse, check, id } from "./http.js";
import { Message, User } from "./models.js";
import { limit } from "./limits.js";
import { dailyQuestions } from "./questions.js";

export function identity(raw, token) {
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  check(
    /^[a-f0-9]{64}$/.test(hash || "") &&
      new Set(params.keys()).size === params.size,
    401,
    "expired",
  );
  params.delete("hash");
  params.sort();
  const data = Array.from(params, ([k, v]) => k + "=" + v).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(data).digest();
  const age = Date.now() / 1000 - Number(params.get("auth_date"));
  check(
    timingSafeEqual(expected, Buffer.from(hash, "hex")) &&
      age >= -30 &&
      age <= 3600,
    401,
    "expired",
  );
  const user = JSON.parse(params.get("user"));
  check(Number.isSafeInteger(user?.id) && user.id > 0, 401, "expired");
  return user;
}

// Telegram fetches the JPEG without cookies. Keep only short-lived random URLs.
const cards = new Map();
export function storyMedia(req, res) {
  const card = cards.get(req.params.token);
  if (!card || card.until <= Date.now()) return res.sendStatus(404);
  res
    .set("Cross-Origin-Resource-Policy", "cross-origin")
    .type("jpeg")
    .send(card.image);
}
export function mini({ post, telegram, renderStory }) {
  return async (req, res) => {
    const { init, action, input } = parse(
      {
        init: z.string().min(1).max(12000),
        action: z.string().max(20),
        input: z.record(z.string(), z.unknown()).default({}),
      },
      req.body,
    );
    const profile = identity(init, process.env.BOT_TOKEN);
    const actor = String(profile.id);
    limit("mini" + actor, 80, 60);
    const call = async (path, body = {}) => {
      try {
        return await post("/" + path, { ...body, actor });
      } catch (e) {
        check(false, 400, e.response?.data?.error || "unavailable");
      }
    };
    if (action === "story") {
      const data = parse(
        {
          id,
          design: z.number().int().min(0).max(37),
          answer: z.string().trim().max(160).optional(),
        },
        input,
      );
      const result = await call("story", { id: data.id, design: data.design });
      const link =
        "https://t.me/" + process.env.BOT_USERNAME + "?start=" + result.code;
      const image = await renderStory(
        result.text,
        link,
        data.design,
        data.answer,
      );
      const key = randomBytes(32).toString("hex");
      if (cards.size >= 48) cards.delete(cards.keys().next().value);
      cards.set(key, { image, until: Date.now() + 300000 });
      setTimeout(() => cards.delete(key), 300000).unref();
      return res.json({
        media: process.env.RENDER_EXTERNAL_URL + "/api/story/" + key + ".jpg",
        link,
        widget: profile.is_premium === true,
      });
    }
    if (action === "register") {
      await call("account", {
        firstName: profile.first_name,
        username: profile.username,
      });
      return res.json({ ok: true });
    }
    if (action === "home") {
      const account = await User.findOne({ telegramId: actor });
      if (!account) return res.json({ register: true });
      const tier = await call("plan");
      const filter = { recipientId: account._id, delivered: true };
      const start = new Date(
        Math.floor((Date.now() + 18000000) / 86400000) * 86400000 -
          18000000 -
          29 * 86400000,
      );
      const [total, groups] = await Promise.all([
        Message.countDocuments(filter),
        Message.aggregate([
          { $match: { ...filter, createdAt: { $gte: start } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  date: "$createdAt",
                  timezone: "Asia/Tashkent",
                  format: "%Y-%m-%d",
                },
              },
              n: { $sum: 1 },
            },
          },
        ]),
      ]);
      const days = Array.from({ length: 30 }, (_, i) => {
        const date = new Date(+start + 18000000 + i * 86400000)
          .toISOString()
          .slice(0, 10);
        return { date, n: groups.find((g) => g._id === date)?.n || 0 };
      });
      return res.json({
        name: profile.first_name,
        questions: dailyQuestions(tier.code),
        tier,
        total,
        days,
        design: account.design,
        link:
          "https://t.me/" +
          process.env.BOT_USERNAME +
          "?start=" +
          (tier.alias || tier.code),
      });
    }
    if (action === "design") {
      const { design } = parse(
        {
          design: z.enum(["iris", "sea", "sunset", "rose", "night", "forest"]),
        },
        input,
      );
      const p = await call("plan");
      check(
        p.premium || ["iris", "sea", "sunset"].includes(design),
        403,
        "premium",
      );
      await User.updateOne({ telegramId: actor }, { design });
      return res.json({ ok: true });
    }
    if (action === "archive") {
      const page = await call("archive", input);
      return res.json({
        ...page,
        items: page.items.map(({ photoId, ...m }) => ({
          ...m,
          photo: !!photoId,
        })),
      });
    }
    if (["chats", "thread", "report", "promo", "support"].includes(action))
      return res.json((await call(action, input)) ?? { ok: true });
    if (action === "invoice") {
      const order = await call("invoice", input);
      const url = await telegram.callApi("createInvoiceLink", {
        title: "Premium · " + order.days + " kun",
        description: "Bir martalik to‘lov. Avtomatik uzaymaydi.",
        currency: "XTR",
        provider_token: "",
        prices: [{ label: "Premium", amount: order.stars }],
        payload: order.payload,
      });
      return res.json({ url });
    }
    if (action === "reply") {
      const body = parse(
        { id, content: z.string().trim().min(1).max(3500) },
        input,
      );
      const msg = await call("reply", body);
      try {
        await telegram.sendMessage(
          msg.chat,
          "↩️ Anonim javob!\n\n" + msg.content,
          {
            protect_content: true,
            link_preview_options: { is_disabled: true },
            reply_markup: {
              inline_keyboard: [
                [
                  { text: "↩️ Javob berish", callback_data: "reply:" + msg.id },
                  { text: "🚩 Shikoyat", callback_data: "report:" + msg.id },
                ],
              ],
            },
          },
        );
      } catch {
        await post("/delivery", { id: msg.id, ok: false });
        check(false, 502, "delivery");
      }
      await post("/delivery", { id: msg.id, ok: true });
      return res.json({ ok: true });
    }
    check(false);
  };
}
