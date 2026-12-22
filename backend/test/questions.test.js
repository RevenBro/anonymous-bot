import test from "node:test";
import assert from "node:assert/strict";
import {
  dailyQuestions,
  decodeDestination,
  destination,
} from "../src/questions.js";
test("Midnight in Tashkent rotates suggestions, existing links keep the original question", () => {
  const code = "q2_" + "X".repeat(19);
  const at = Date.parse("2026-01-01T19:00:00Z");
  const before = dailyQuestions(code, at - 1);
  const after = dailyQuestions(code, at);
  assert.deepEqual(before[1], after[0]);
  assert.deepEqual(decodeDestination(code), { code });
  for (const { payload, question } of before)
    assert.deepEqual(decodeDestination(destination.parse(payload)), {
      code,
      question,
    });
});
