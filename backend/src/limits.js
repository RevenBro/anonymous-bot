import { createHash } from "node:crypto";
import { check } from "./http.js";
// Only RAM. Never include these keys in exceptions or telemetry.
const windows = new Map();
setInterval(() => {
  for (const [key, value] of windows)
    if (value.until <= Date.now()) windows.delete(key);
}, 30000).unref();
export function limit(key, max, seconds) {
  let bucket = windows.get(key);
  if (!bucket || bucket.until <= Date.now()) {
    check(windows.size < 100000, 429, "slow");
    bucket = { count: 0, until: Date.now() + seconds * 1000 };
    windows.set(key, bucket);
  }
  check(++bucket.count <= max, 429, "slow");
}
export function inspect(actor, text, config) {
  const normalized = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Cf}\s]+/gu, " ")
    .trim();
  check(normalized.length > 0 && /[^\s\p{Cf}\p{Cc}]/u.test(text));
  check(text.length <= config.maxLength, 400, "length");
  limit("send" + actor, config.maxMessages, config.intervalSeconds);
  limit("burst" + actor, 1, 2);
  limit(
    "dup" + actor + ":" + createHash("sha256").update(normalized).digest("hex"),
    1,
    120,
  );
  check(
    (normalized.match(/https?:\/\/|www\.|t\.me\//g) || []).length < 3 &&
      !/(.)\1{19}/u.test(normalized),
    400,
    "spam",
  );
  const flags = [];
  // A transient UTC-day counter. Never attach quota usage to an owner record.
  limit(
    "daily:" + Math.floor(Date.now() / 86400000) + ":" + actor,
    config.daily,
    86400,
  );
  if (/https?:\/\/|www\.|t\.me\/|free money|tez boy/.test(normalized))
    flags.push("Possible spam");
  if (/kill you|ahmoq|idiot|o[‘'’ʻ]?ldiraman/.test(normalized))
    flags.push("Possible abuse");
  return flags;
}
