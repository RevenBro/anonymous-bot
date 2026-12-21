import { z } from "zod";
export const id = z.string().regex(/^[0-9a-f]{24}$/);
export const parse = (schema, data) => z.strictObject(schema).parse(data);
export function check(ok, status = 400, message = "Invalid request") {
  if (!ok) throw Object.assign(new Error(message), { publicStatus: status });
}
export function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.publicStatus)
    return res.status(err.publicStatus).json({ error: err.message });
  const status =
    err instanceof z.ZodError || err.type === "entity.parse.failed"
      ? 400
      : err.code === 11000
        ? 409
        : err.status === 413
          ? 413
          : 500;
  if (status === 500)
    console.error("API operation failed", req.method, req.route?.path);
  res
    .status(status)
    .json({
      error:
        status === 500
          ? "Service unavailable"
          : status === 409
            ? "Already exists"
            : "Invalid request",
    });
}
