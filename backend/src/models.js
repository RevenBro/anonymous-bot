import { Schema, model } from "mongoose";
const ref = (name) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required: true,
});
const make = (name, fields, indexes = []) => {
  const schema = new Schema(fields, {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  });
  for (const index of indexes) schema.index(index);
  return model(name, schema);
};
const unique = { type: String, required: true, unique: true };
export const User = make(
  "User",
  {
    telegramId: { ...unique, select: false },
    username: String,
    firstName: String,
    referralCode: unique,
    alias: { type: String, unique: true, sparse: true },
    premiumUntil: Date,
    design: { type: String, default: "iris" },
    invites: { type: Number, default: 0 },
    storyOpens: { type: Number, default: 0 },
    storySignups: { type: Number, default: 0 },
    isBlocked: { type: Boolean, default: false },
  },
  [{ createdAt: -1 }, { isBlocked: 1 }, { username: 1 }],
);
export const Order = make("Order", {
  account: ref("User"),
  days: Number,
  stars: Number,
  paidAt: Date,
  charge: { type: String, unique: true, sparse: true },
  checkout: String,
  expiresAt: { type: Date, expires: 0 },
});
export const Ticket = make(
  "Ticket",
  { account: ref("User"), question: String, answer: String },
  [{ account: 1, createdAt: -1 }],
);
export const Message = make(
  "Message",
  {
    recipientId: { ...ref("User"), required: false },
    content: { type: String, required: true, maxlength: 3500 },
    question: String,
    messageType: { type: String, default: "text", enum: ["text", "photo"] },
    photoId: { type: String, select: false },
    thumbnail: String,
    delivered: { type: Boolean, default: false },
    expiresAt: { type: Date, expires: 0 },
    isReported: { type: Boolean, default: false },
    moderationStatus: {
      type: String,
      default: "pending",
      enum: ["pending", "reviewed", "inappropriate"],
    },
    flags: [String],
  },
  [
    { recipientId: 1, delivered: 1, createdAt: -1 },
    { delivered: 1, createdAt: -1 },
    { isReported: 1, moderationStatus: 1, createdAt: -1 },
  ],
);
export const Report = make("Report", {
  messageId: { ...ref("Message"), unique: true },
  reason: String,
  status: String,
});
export const Admin = make("Admin", {
  username: unique,
  email: unique,
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["owner", "moderator"] },
  isActive: { type: Boolean, default: true },
  version: { type: Number, default: 0 },
});
export const Tariffs = make("Tariffs", {
  _id: String,
  prices: { type: Map, of: Number },
});
export const Settings = make("Settings", {
  _id: String,
  enabled: { type: Boolean, default: true },
  maintenance: { type: Boolean, default: false },
  maxLength: { type: Number, default: 3500 },
  maxMessages: { type: Number, default: 5 },
  intervalSeconds: { type: Number, default: 60 },
  welcome: {
    type: String,
    default: "Assalomu alaykum! Bu yerda anonim xabar yuborishingiz mumkin.",
  },
});
export const Audit = make(
  "Audit",
  { actor: String, action: String, target: String },
  [{ createdAt: -1 }],
);
export const Promo = make("Promo", {
  code: unique,
  days: Number,
  expiresAt: Date,
  remaining: Number,
  used: [Schema.Types.ObjectId],
  active: { type: Boolean, default: true },
});
export const settings = () =>
  Settings.findById("global")
    .lean()
    .then(
      (doc) =>
        doc ??
        Settings.findByIdAndUpdate(
          "global",
          { $setOnInsert: { _id: "global" } },
          { upsert: true, returnDocument: "after" },
        ).lean(),
    );
