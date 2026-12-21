import { Router } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Admin, Audit } from "./models.js";
import { parse, id, check } from "./http.js";
import { owner, change } from "./admin.js";
const password = z
  .string()
  .min(12)
  .refine((v) => Buffer.byteLength(v) <= 72);
const email = z.string().trim().toLowerCase().pipe(z.email());
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_-]{3,32}$/);
const safe = (a) => ({
  id: a.id,
  username: a.username,
  role: a.role,
  email: a.email,
});
export async function bootstrap() {
  if (await Admin.exists({ role: "owner" })) return;
  await Admin.create({
    email: email.parse(process.env.ADMIN_EMAIL),
    username: "owner",
    role: "owner",
    passwordHash: await bcrypt.hash(
      password.parse(process.env.ADMIN_PASSWORD),
      12,
    ),
  });
}
const auth = Router();
const cookie = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/api/admin",
});
const fallback = await bcrypt.hash("unavailable", 12);
auth.post(
  "/login",
  rateLimit({ limit: 10, windowMs: 900000 }),
  async (req, res) => {
    const {
      login,
      password: secret,
      remember,
    } = parse(
      {
        login: z.string().trim().min(1).max(254).toLowerCase(),
        password: z
          .string()
          .min(1)
          .max(72)
          .refine((v) => Buffer.byteLength(v) <= 72),
        remember: z.boolean().default(false),
      },
      req.body,
    );
    const a = await Admin.findOne({
      $or: [{ username: login }, { email: login }],
    }).select("+passwordHash");
    const valid = await bcrypt.compare(secret, a?.passwordHash || fallback);
    check(valid && a?.isActive, 401, "Invalid credentials");
    const ttl = remember ? 604800 : 3600;
    const token = jwt.sign({ v: a.version }, process.env.JWT_SECRET, {
      subject: a.id,
      expiresIn: ttl,
      algorithm: "HS256",
      audience: "admin",
    });
    await Audit.create({ actor: a.username, action: "Admin login" });
    res
      .cookie("session", token, {
        ...cookie(),
        ...(remember ? { maxAge: ttl * 1000 } : {}),
      })
      .json(safe(a));
  },
);
auth.use(async (req, res, next) => {
  let claims;
  try {
    claims = jwt.verify(req.cookies.session, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      audience: "admin",
    });
  } catch {
    check(false, 401, "Sign in required");
  }
  req.admin = await Admin.findOne({
    _id: claims.sub,
    isActive: true,
    version: claims.v,
  });
  check(req.admin, 401, "Sign in required");
  next();
});
auth.get("/me", (req, res) => res.json(safe(req.admin)));
auth.post("/logout", async (req, res) => {
  await change(req, "Admin logout", req.admin.id, (s) =>
    Admin.findByIdAndUpdate(
      req.admin.id,
      { $inc: { version: 1 } },
      { session: s },
    ),
  );
  res.clearCookie("session", cookie()).sendStatus(204);
});
auth.get("/admins", owner, async (req, res) =>
  res.json(await Admin.find().select("username email role isActive createdAt")),
);
auth.post("/admins", owner, async (req, res) => {
  const data = parse({ username, email, password }, req.body);
  const passwordHash = await bcrypt.hash(data.password, 12);
  await change(req, "Moderator added", data.username, (s) =>
    Admin.create(
      [
        {
          username: data.username,
          email: data.email,
          role: "moderator",
          passwordHash,
        },
      ],
      { session: s },
    ),
  );
  res.sendStatus(201);
});
auth.patch("/admins/:id", owner, async (req, res) => {
  const target = id.parse(req.params.id);
  const { isActive } = parse({ isActive: z.boolean() }, req.body);
  await change(
    req,
    isActive ? "Moderator enabled" : "Moderator disabled",
    target,
    (s) =>
      Admin.findOneAndUpdate(
        { _id: target, role: "moderator" },
        { isActive, $inc: { version: 1 } },
        { session: s },
      ),
  );
  res.sendStatus(204);
});
export default auth;
