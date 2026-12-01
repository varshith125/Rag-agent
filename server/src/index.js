import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { config, missingConfig } from "./lib/config.js";
import chatRouter from "./routes/chat.js";
import documentsRouter from "./routes/documents.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, "../../client/dist");

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
    },
  },
}));
app.use(express.json({ limit: "64kb" }));

const chatLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false,
  message: { error: "Too many questions. Wait a minute and try again." } });
const adminLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false,
  message: { error: "Too many requests. Wait a few minutes and try again." } });

app.get("/api/health", (_req, res) => {
  res.json({ ok: missingConfig.length === 0, missing: missingConfig });
});
app.use("/api/chat", chatLimiter, chatRouter);
app.use("/api/documents", adminLimiter, documentsRouter);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { maxAge: "1h", index: false }));
  app.get("*", (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

app.use((err, _req, res, _next) => {
  console.error("[server]", err);
  res.status(500).json({ error: "Something went wrong on the server." });
});

// On Vercel the app runs as a serverless function (see api/index.js), so it must not listen on a port.
if (!process.env.VERCEL) {
  app.listen(config.port, () => {
    console.log(`RAG server listening on http://localhost:${config.port}`);
    if (missingConfig.length) console.warn("Missing environment variables:", missingConfig.join(", "));
  });
}

export default app;
