import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "../src/limits.js";
test("Different uncaptioned photos are distinct and failed deliveries release quota", (t) => {
  let time = Date.now();
  t.mock.method(Date, "now", () => time);
  const send = (hash) => {
    time += 2500;
    return inspect(
      "123",
      "📷 Rasm",
      { maxLength: 500, maxMessages: 20, intervalSeconds: 60, daily: 30 },
      hash.repeat(64),
    );
  };
  send("a");
  const b = send("b");
  b.rollback();
  b.rollback();
  send("b");
  assert.throws(() => send("b"), /slow/);
  send("c");
  assert.throws(() => send("d"), /slow/);
});
