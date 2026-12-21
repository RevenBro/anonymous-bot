import test from "node:test";
import assert from "node:assert/strict";
import { createBot } from "../src/bot.js";
test("Visitor profile stays out of recipient notification", async () => {
  const calls = [],
    sent = [];
  const bot = createBot("test", "unitbot", async (path, data) => {
    calls.push([path, data]);
    if (path === "/paid") return { duplicate: false };
    if (path === "/open") return { welcome: "Salom", maxLength: 500 };
    if (path === "/messages")
      return { id: "a".repeat(24), chat: "98765", content: data.content };
  });
  bot.botInfo = {
    id: 9,
    is_bot: true,
    username: "unitbot",
    first_name: "Unit",
  };
  bot.use(() => {});
  // Override the transport on Telegraf contexts for this test only.
  const proto = Object.getPrototypeOf(bot.telegram);
  const original = proto.callApi;
  proto.callApi = async (method, payload) => sent.push({ method, payload });
  try {
    const update = (text) =>
      bot.handleUpdate({
        update_id: 1,
        message: {
          message_id: 1,
          date: 1,
          chat: { id: 12345, type: "private" },
          from: { id: 12345, username: "visitor", first_name: "Private" },
          text,
          entities: text.startsWith("/")
            ? [{ type: "bot_command", offset: 0, length: 6 }]
            : [],
        },
      });
    await update("/start " + "a".repeat(22));
    await update("Salom 🤗");
    assert.deepEqual(
      calls.map((c) => c[0]),
      ["/open", "/messages", "/delivery"],
    );
    assert(!JSON.stringify(calls).includes("visitor"));
    const received = sent.find((x) => x.payload.chat_id === "98765");
    assert.equal(received.method, "sendMessage");
    assert.match(received.payload.text, /Salom 🤗/);
    assert.doesNotMatch(JSON.stringify(received), /12345|visitor|Private/);
    const from = { id: 12345, first_name: "Private" };
    const receipt = {
      currency: "XTR",
      total_amount: 65,
      invoice_payload: "a".repeat(24),
    };
    await bot.handleUpdate({
      update_id: 2,
      pre_checkout_query: { from, id: "q", ...receipt },
    });
    assert.equal(calls.at(-1)[0], "/checkout");
    assert.equal(sent.at(-1).method, "answerPreCheckoutQuery");
    assert.equal(sent.at(-1).payload.ok, true);
    await bot.handleUpdate({
      update_id: 3,
      message: {
        message_id: 3,
        date: 1,
        chat: { id: 12345, type: "private" },
        from,
        successful_payment: { ...receipt, telegram_payment_charge_id: "test" },
      },
    });
    assert.equal(calls.at(-1)[0], "/paid");
  } finally {
    proto.callApi = original;
  }
});
