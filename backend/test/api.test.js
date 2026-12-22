import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../src/app.js";
import { bootstrap } from "../src/auth.js";
import { User, Message, Report, Audit, settings } from "../src/models.js";
import { randomUUID, createHmac } from "node:crypto";
test("Anonymous delivery, authorization and moderation", async (t) => {
  const db = await MongoMemoryReplSet.create({
    binary: { version: "7.0.24" },
    replSet: { count: 1 },
  });
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  const origin = "http://localhost:5173",
    password = randomUUID(),
    key = randomUUID();
  Object.assign(process.env, {
    JWT_SECRET: randomUUID(),
    BOT_API_KEY: key,
    ADMIN_PASSWORD: password,
    ADMIN_EMAIL: "owner@example.org",
    FRONTEND_URL: origin,
  });
  await mongoose.connect(db.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await bootstrap();
  const api = request(createApp());
  const bot = (path, body, status = 200) =>
    api
      .post("/api/bot/" + path)
      .set("Authorization", "Bearer " + key)
      .send(body)
      .expect(status);
  const login = async (login, password) =>
    (
      await api
        .post("/api/admin/login")
        .set("Origin", origin)
        .send({ login, password })
        .expect(200)
    ).headers["set-cookie"][0].split(";")[0];
  const as =
    (cookie) =>
    (method, path, body, status = 200) =>
      api[method]("/api/admin/" + path)
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send(body)
        .expect(status);
  await api.get("/api/admin/users").expect(401);
  await api.post("/api/bot/account").expect(401);
  await api.post("/api/admin/login").send({}).expect(403);
  await api
    .post("/api/admin/login")
    .set("Origin", origin)
    .send({ login: { $ne: null }, password })
    .expect(400);
  const owner = as(await login("owner", password));
  const profile = { actor: "12345", firstName: "Owner", username: "test" };
  const { code } = (await bot("account", profile)).body;
  assert.equal((await bot("account", profile)).body.code, code);
  await bot("open", { actor: profile.actor, code }, 400);
  const actor = "98765432101";
  const [prompt] = (await bot("questions", { actor: profile.actor })).body;
  assert.equal(
    (await bot("open", { actor, code: prompt.payload })).body.question,
    prompt.question,
  );
  await bot("open", { actor: profile.actor, code: prompt.payload }, 400);
  await bot("open", { actor, code: "q999_" + code }, 404);
  const data = { actor, code: prompt.payload, content: "Salom 🌙" };
  await bot("open", { actor, code });
  await bot("messages", { ...data, content: " " }, 400);
  await bot("messages", { ...data, actor: { $ne: null } }, 400);
  const { id } = (await bot("messages", data)).body;
  await bot("messages", data, 429);
  await bot("delivery", { id, ok: true }, 204);
  const token = randomUUID();
  process.env.BOT_TOKEN = token;
  process.env.BOT_USERNAME = "testbot";
  process.env.RENDER_EXTERNAL_URL = "https://app.example";
  const miniApi = request(
    createApp({
      handler: (_, res) => res.sendStatus(403),
      renderStory: async () => Buffer.from("jpeg"),
      post: async (path, params) => (await bot(path.slice(1), params)).body,
    }),
  );
  function signed(age = 0) {
    const params = new URLSearchParams({
      auth_date: String(Math.floor(Date.now() / 1000) - age),
      user: JSON.stringify({ id: Number(profile.actor), first_name: "Owner" }),
    });
    const secret = createHmac("sha256", "WebAppData").update(token).digest();
    const hash = createHmac("sha256", secret)
      .update(
        "auth_date=" + params.get("auth_date") + "\nuser=" + params.get("user"),
      )
      .digest("hex");
    params.set("hash", hash);
    return params.toString();
  }
  const mini = (action, input = {}, init = signed(), status = 200) =>
    miniApi.post("/api/mini").send({ action, input, init }).expect(status);
  await mini("home", {}, signed(3700), 401);
  await mini("home", {}, signed().replace("Owner", "Other"), 401);
  await mini("home", {}, signed() + "&user=bad", 401);
  const summary = (await mini("home")).body;
  assert.equal(summary.total, 1);
  assert.equal(summary.days.at(-1).n, 1);
  assert.equal((await mini("archive", { actor })).body.items[0]._id, id);
  await mini("design", { design: "sea" });
  await mini("design", { design: "night" }, signed(), 403);
  await mini("delivery", {}, signed(), 400);
  const story = { actor: profile.actor, id, design: 0 };
  const share = (await mini("story", { id, design: 0 })).body;
  assert.equal(share.widget, false);
  assert.match(share.link, /^https:\/\/t.me\/testbot\?start=/);
  await miniApi
    .get(new URL(share.media).pathname)
    .expect("Content-Type", /jpeg/)
    .expect(200);
  await miniApi.get("/api/story/unknown.jpg").expect(404);
  assert.deepEqual((await bot("story", story)).body, {
    text: data.content,
    code: "st_" + code,
  });
  await bot("story", { ...story, actor }, 404);
  await bot("story", { ...story, design: 3 }, 403);
  assert.equal((await owner("get", "messages")).body.total, 0);
  await bot("report", { actor, id, reason: "spam" }, 404);
  const reaction = { id, actor: profile.actor, emoji: "👍" };
  await bot("reaction", { ...reaction, actor }, 404);
  await bot("reaction", { ...reaction, emoji: "bad" }, 400);
  assert.equal((await bot("reaction", reaction)).body.chat, actor);
  await bot("reaction", reaction, 409);
  assert.deepEqual((await bot("archive", { actor })).body.items, []);
  const archive = (await bot("archive", { actor: profile.actor })).body.items;
  assert.equal(archive[0]._id, id);
  assert.equal(archive[0].question, prompt.question);
  assert.equal(archive[0].recipientId, undefined);
  assert.equal(
    (await bot("archive", { actor: profile.actor, before: id })).body.items
      .length,
    0,
  );
  await bot("reply", { actor, id, content: "wrong" }, 404);
  const reply = (
    await bot("reply", { actor: profile.actor, id, content: "Rahmat" })
  ).body;
  assert.equal(reply.chat, actor);
  await bot("delivery", { id: reply.id, ok: true }, 204);
  await bot("thread", { actor: "555", id }, 404);
  const thread = (await bot("thread", { actor, id })).body;
  assert.deepEqual(
    thread.items.map((m) => m.mine),
    [true, false],
  );
  assert.equal(thread.turn, true);
  assert.equal(
    (await bot("chats", { actor: profile.actor })).body.items[0].turn,
    false,
  );
  await bot("thread", { actor, id, close: true }, 204);
  assert.deepEqual((await bot("chats", { actor })).body.items, []);
  await bot("thread", { actor: profile.actor, id }, 404);
  await bot("reply", { actor: profile.actor, id, content: "again" }, 404);
  assert.equal((await Message.findById(reply.id)).recipientId, undefined);
  for (let i = 0; i < 2; i++)
    await bot("report", { actor: profile.actor, id, reason: "spam" }, 204);
  assert.equal(await Report.countDocuments(), 1);
  assert.equal(await User.countDocuments(), 1);
  for (const m of [User, Message, Report, Audit])
    assert(
      !JSON.stringify(await m.collection.find().toArray()).includes(actor),
    );
  const result = (await owner("get", "dashboard")).body;
  assert.equal(result.active, 1);
  assert.equal(result.messages, 2);
  assert.equal(result.pending, 1);
  const users = (await owner("get", "users?q=test")).body;
  assert.equal(users.items[0].received, 1);
  assert(!JSON.stringify(users).includes("telegramId"));
  const uid = users.items[0]._id;
  await bot("story", story, 404);
  const pic = (
    await bot("messages", {
      actor: "991",
      code,
      photo: true,
      digest: "a".repeat(64),
      content: "📷 Rasm",
    })
  ).body;
  await bot(
    "delivery",
    { id: pic.id, ok: true, photoId: "sanitized", thumbnail: "/9j/AAAA" },
    204,
  );
  assert.equal(
    (await bot("archive", { actor: profile.actor })).body.items[0].photoId,
    "sanitized",
  );
  await bot(
    "report",
    { actor: profile.actor, id: pic.id, reason: "other" },
    204,
  );
  const reported = (await owner("get", "messages")).body.items.find(
    (m) => m._id === pic.id,
  );
  assert.equal(reported.photoId, undefined);
  assert.equal(reported.messageType, "photo");
  await owner("delete", "messages/" + pic.id, undefined, 204);
  await owner(
    "post",
    "promos",
    { code: "BONUS", days: 7, remaining: 2, validDays: 3 },
    201,
  );
  // Start the membership scenario outside the messaging flood window.
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now + 31000);
  const redeem = { actor: profile.actor, code: "bonus" };
  const alias = { actor: profile.actor, alias: "aziz_01" };
  await bot("alias", alias, 403);
  assert.equal((await bot("promo", redeem)).body.premium, true);
  await bot("alias", { ...alias, alias: "premium" }, 409);
  await bot("alias", alias);
  await bot("alias", { ...alias, alias: "othername" }, 409);
  await bot("open", { actor, code: alias.alias });
  await bot("open", { actor: profile.actor, code: alias.alias }, 400);
  await bot("promo", redeem, 400);
  await owner("patch", "users/" + uid + "/premium", { days: 0 }, 204);
  await bot("open", { actor, code: alias.alias });
  await bot("open", { actor, code });
  await bot("open", { actor, code: "st_" + code });
  assert.equal((await bot("plan", { actor: profile.actor })).body.daily, 30);
  for (const who of ["711", "712", "712", "713"])
    await bot("account", { actor: who, firstName: "Guest", invite: code });
  for (let i = 0; i < 2; i++)
    await bot("account", {
      actor: "714",
      firstName: "Guest",
      storySource: code,
    });
  const tier = (await bot("plan", { actor: profile.actor })).body;
  assert.equal(tier.storySignups, 1);
  assert.equal(tier.storyOpens, 1);
  assert.equal(tier.invites, 3);
  assert.equal(tier.daily, 200);
  assert.equal(tier.archive, 90);
  const extra = (
    await bot("messages", { actor: "993", code, content: "Hello" })
  ).body;
  await bot("delivery", { id: extra.id, ok: true }, 204);
  assert.equal(
    (await bot("story", { ...story, id: extra.id, design: 32 })).body.text,
    "Hello",
  );
  await bot("story", { ...story, id: extra.id, design: 38 }, 400);
  const invoice = (await bot("invoice", { actor: profile.actor, days: 30 }))
    .body;
  assert.equal(invoice.stars, 65);
  const prices = { 7: 10, 30: 50, 90: 150, 180: 300, 365: 500 };
  await owner("patch", "prices", { ...prices, 7: 0 }, 400);
  await owner("patch", "prices", prices, 204);
  assert.deepEqual((await owner("get", "billing")).body.prices, prices);
  assert.equal(
    (await bot("invoice", { actor: profile.actor, days: 30 })).body.stars,
    50,
  );
  assert.equal(
    (await owner("get", "users")).body.total,
    await User.countDocuments(),
  );
  const receipt = {
    actor: profile.actor,
    payload: invoice.payload,
    amount: 65,
    currency: "XTR",
  };
  await bot("checkout", { ...receipt, query: "q", amount: 1 }, 400);
  await bot("checkout", { ...receipt, query: "q", actor: "711" }, 400);
  await bot("checkout", { ...receipt, query: "q" }, 204);
  await bot("checkout", { ...receipt, query: "q2" }, 400);
  const paid = { ...receipt, charge: "test-only" };
  const until = (await bot("paid", paid)).body.until;
  assert.equal(Date.parse(until) - Date.parse(tier.until), 30 * 86400000);
  assert.equal((await bot("paid", paid)).body.duplicate, true);
  assert.equal((await bot("plan", { actor: profile.actor })).body.until, until);
  clock.mock.restore();
  const [ticket] = (
    await bot("support", { actor: profile.actor, question: "Help" })
  ).body;
  await owner("patch", "tickets/" + ticket._id, { answer: "Done" }, 204);
  assert.equal(
    (await bot("support", { actor: profile.actor })).body[0].answer,
    "Done",
  );
  assert.equal((await bot("support", { actor: "711" })).body.length, 0);
  assert.equal((await owner("get", "billing")).body.orders.length, 1);
  assert.equal(
    (await owner("get", "messages?recipient=" + uid)).body.items[0].content,
    data.content,
  );
  await owner("patch", "users/" + uid, { isBlocked: true }, 204);
  await bot("open", { actor, code }, 404);
  await owner("patch", "users/" + uid, { isBlocked: false }, 204);
  await owner("patch", "messages/" + id, { status: "reviewed" }, 204);
  await owner("delete", "messages/" + id, undefined, 204);
  assert.equal(await Report.countDocuments(), 0);
  const { _id, createdAt, updatedAt, ...cfg } = await settings();
  await owner("patch", "settings", { ...cfg, maintenance: true }, 204);
  await bot("open", { actor, code }, 503);
  await owner(
    "post",
    "admins",
    { username: "staff", email: "staff@example.org", password },
    201,
  );
  const staff = as(await login("staff", password));
  await staff("get", "settings", undefined, 403);
  await staff("get", "promos", undefined, 403);
  await staff("get", "billing", undefined, 403);
  await staff("patch", "prices", prices, 403);
  await staff("get", "stars", undefined, 403);
  await owner("post", "logout", {}, 204);
  await owner("get", "me", undefined, 401);
});
