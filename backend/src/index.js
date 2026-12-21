import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { bootstrap } from "./auth.js";
import { settings } from "./models.js";
async function main() {
  const {
    MONGO_URI,
    JWT_SECRET,
    BOT_API_KEY,
    FRONTEND_URL,
    PORT = 4000,
    NODE_ENV,
  } = process.env;
  if (
    ![JWT_SECRET, BOT_API_KEY].every((x) => x?.length >= 32) ||
    JWT_SECRET === BOT_API_KEY ||
    new URL(FRONTEND_URL).origin !== FRONTEND_URL ||
    (NODE_ENV === "production" && !FRONTEND_URL.startsWith("https://"))
  )
    throw Error();
  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
  await settings();
  await bootstrap();
  const cloud = process.env.RENDER_EXTERNAL_URL
    ? await (await import("../../webhook.mjs")).setup(Number(PORT))
    : null;
  const server = createApp(cloud?.handler).listen(
    Number(PORT),
    NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
    async () => {
      try {
        await cloud?.register();
        console.log("API ready");
      } catch {
        console.error("Webhook registration failed");
        server.close(() => mongoose.disconnect());
      }
    },
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => server.close(() => mongoose.disconnect()));
}
main().catch(async () => {
  console.error("API startup failed. Check environment and database.");
  await mongoose.disconnect();
  process.exitCode = 1;
});
