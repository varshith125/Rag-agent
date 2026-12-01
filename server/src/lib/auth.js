import { timingSafeEqual, createHash } from "node:crypto";
import { config } from "./config.js";

const digest = (value) => createHash("sha256").update(String(value)).digest();

export function requireAdmin(req, res, next) {
  if (!config.adminPassword) {
    return res.status(503).json({ error: "ADMIN_PASSWORD is not set on the server." });
  }
  const provided = req.get("x-admin-key") || "";
  const ok = provided && timingSafeEqual(digest(provided), digest(config.adminPassword));
  if (!ok) return res.status(401).json({ error: "Wrong admin password." });
  next();
}
