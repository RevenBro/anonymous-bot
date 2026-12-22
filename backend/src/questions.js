import { z } from "zod";
import { check } from "./http.js";
// Public deep links use permanent indices. Append new prompts without reordering.
const prompts = [
  "Meni uchta so‘z bilan qanday ta’riflaysiz?",
  "Birga o‘tgan qaysi kunimizni yana takrorlardingiz?",
  "Menga qaysi qo‘shiqni tavsiya qilasiz?",
  "Meni birinchi ko‘rganingizda qanday fikrda edingiz?",
  "Qaysi odatim sizga yoqadi?",
  "Menga bitta foydali maslahat bersangiz, nima derdingiz?",
  "Birga sayohat qilsak, qayerga borardik?",
  "Meni qaysi kitob qahramoniga o‘xshatasiz?",
  "Sizni oxirgi marta nima chin dildan kuldirdi?",
  "Menga qanday yangi mashg‘ulotni tavsiya qilasiz?",
  "Qaysi kichik yaxshiligim esingizda qolgan?",
  "Birga qanday loyiha boshlashimiz mumkin?",
  "Siz uchun yaxshi do‘st bo‘lish nimani anglatadi?",
  "Bugun kayfiyatingizni nima ko‘tardi?",
];
export const destination = z
  .string()
  .regex(/^(?:(?:q\d{1,3}_|st_)?[A-Za-z0-9_-]{22}|[a-z][a-z0-9_]{3,17})$/);
export function decodeDestination(value) {
  if (value.length <= 22) return { code: value };
  if (value.startsWith("st_")) return { code: value.slice(3), story: true };
  const [prefix] = value.split("_");
  const question = prompts[Number(prefix.slice(1))];
  check(question, 404, "missing");
  return { code: value.slice(-22), question };
}
export function dailyQuestions(code, now = Date.now()) {
  const day = Math.floor((now + 18000000) / 86400000);
  return prompts.map((_, i) => {
    const index = (day + i) % prompts.length;
    return { question: prompts[index], payload: "q" + index + "_" + code };
  });
}
