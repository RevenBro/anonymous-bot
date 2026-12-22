import { createBot } from "./bot/src/bot.js";
import { renderStory } from "./bot/src/story.js";
import { timingSafeEqual } from "node:crypto";
export async function setup(port) {
  const {
    BOT_TOKEN,
    BOT_USERNAME,
    BOT_API_KEY,
    WEBHOOK_SECRET,
    RENDER_EXTERNAL_URL,
  } = process.env;
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(WEBHOOK_SECRET || "")) throw Error();
  const post = async (path, data) => {
    const res = await fetch("http://127.0.0.1:" + port + "/api/bot" + path, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + BOT_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw { response: { data: await res.json() } };
    return res.status === 204 ? null : res.json();
  };
  const bot = createBot(BOT_TOKEN, BOT_USERNAME, post);
  bot.botInfo = await bot.telegram.getMe();
  if (bot.botInfo.username !== BOT_USERNAME) throw Error();
  const seen = new Set();
  return {
    post,
    telegram: bot.telegram,
    renderStory,
    register: () =>
      bot.telegram.setWebhook(RENDER_EXTERNAL_URL + "/telegram", {
        secret_token: WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query", "pre_checkout_query"],
        max_connections: 1,
      }),
    async handler(req, res) {
      const token = Buffer.from(
        req.get("X-Telegram-Bot-Api-Secret-Token") || "",
      );
      if (
        token.length !== WEBHOOK_SECRET.length ||
        !timingSafeEqual(token, Buffer.from(WEBHOOK_SECRET))
      )
        return res.sendStatus(403);
      const id = req.body?.update_id;
      if (!Number.isSafeInteger(id)) return res.sendStatus(400);
      if (seen.has(id)) return res.sendStatus(200);
      seen.add(id);
      if (seen.size > 5000) seen.delete(seen.values().next().value);
      try {
        await bot.handleUpdate(req.body);
      } catch {
        seen.delete(id);
        return res.sendStatus(503);
      }
      res.sendStatus(200);
    },
  };
}
