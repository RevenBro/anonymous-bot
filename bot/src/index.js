import "dotenv/config";
import axios from "axios";
import { createBot } from "./bot.js";
const { BOT_TOKEN, BOT_USERNAME, BACKEND_API_URL, BOT_API_KEY } = process.env;
async function start() {
  if (
    !BOT_TOKEN ||
    !BOT_USERNAME ||
    !BACKEND_API_URL ||
    !(BOT_API_KEY?.length >= 32)
  )
    throw Error();
  const url = new URL(BACKEND_API_URL);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    throw Error();
  const api = axios.create({
    baseURL: url.href + "/bot",
    headers: { Authorization: "Bearer " + BOT_API_KEY },
    timeout: 10000,
    maxRedirects: 0,
  });
  const bot = createBot(
    BOT_TOKEN,
    BOT_USERNAME,
    async (path, body) => (await api.post(path, body)).data,
  );
  bot.botInfo = await bot.telegram.getMe();
  if ((await bot.telegram.getWebhookInfo()).url) throw Error();
  if (bot.botInfo.username.toLowerCase() !== BOT_USERNAME.toLowerCase())
    throw Error();
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => bot.stop(signal));
  await bot.launch(
    { allowedUpdates: ["message", "callback_query", "pre_checkout_query"] },
    () => console.log("Polling worker ready"),
  );
}
start().catch(() => {
  console.error(
    "Bot stopped. Check configuration, connectivity and polling ownership.",
  );
  process.exitCode = 1;
});
