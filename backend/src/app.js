import express from "express";
import { resolve } from "node:path";
import helmet from "helmet";
import cors from "cors";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import auth from "./auth.js";
import admin from "./admin.js";
import bot from "./bot.js";
import { mini, storyMedia } from "./mini.js";
import { errors, check } from "./http.js";
export function createApp(webhook) {
  const app = express();
  app.locals.telegram = webhook?.telegram;
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 0));
  const standard = helmet();
  const appHelmet = helmet({
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", "https://telegram.org"],
        "frame-ancestors": [
          "'self'",
          "https://web.telegram.org",
          "https://*.telegram.org",
        ],
      },
    },
  });
  app.use((req, res, next) =>
    (req.path.startsWith("/mini/") ? appHelmet : standard)(req, res, next),
  );
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/health", (_, res) =>
    res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503),
  );
  app.use(express.json({ limit: "32kb" }));
  if (webhook) app.post("/telegram", webhook.handler);
  app.get("/api/story/:token.jpg", storyMedia);
  if (webhook?.post)
    app.post(
      "/api/mini",
      rateLimit({ limit: 180, windowMs: 60000 }),
      mini(webhook),
    );
  app.use("/api/bot", bot);
  app.use(
    "/api/admin",
    cors({ origin: process.env.FRONTEND_URL, credentials: true }),
    cookies(),
    rateLimit({ limit: 240, windowMs: 60000 }),
    (req, res, next) => {
      if (req.method !== "GET")
        check(
          req.get("origin") === process.env.FRONTEND_URL,
          403,
          "Origin denied",
        );
      next();
    },
    auth,
    admin,
  );
  if (webhook) {
    const root = resolve("public");
    app.use(express.static(root));
    app.get(
      ["/users", "/settings", "/logs", "/moderation", "/messages"],
      (req, res) => res.sendFile("index.html", { root }),
    );
  }
  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errors);
  return app;
}
