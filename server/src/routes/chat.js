import { Router } from "express";
import { config } from "../lib/config.js";

const router = Router();
const SESSION_RE = /^[A-Za-z0-9_-]{8,100}$/;

router.post("/", async (req, res) => {
  const { sessionId, message } = req.body || {};
  const text = typeof message === "string" ? message.trim() : "";

  if (!SESSION_RE.test(sessionId || "")) {
    return res.status(400).json({ error: "Invalid session id." });
  }
  if (!text || text.length > 4000) {
    return res.status(400).json({ error: "Send a question between 1 and 4,000 characters." });
  }

  try {
    const upstream = await fetch(config.n8nChatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sendMessage", sessionId, chatInput: text }),
      signal: AbortSignal.timeout(120000),
    });

    if (!upstream.ok) {
      console.error("[chat] n8n responded", upstream.status);
      const msg = upstream.status === 404
        ? "The assistant workflow is not published in n8n."
        : "The assistant could not answer right now. Try again in a moment.";
      return res.status(502).json({ error: msg });
    }

    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = { output: raw }; }
    const item = Array.isArray(data) ? data[0] : data;
    const answer = item?.output ?? item?.text ?? item?.response;

    if (!answer) return res.status(502).json({ error: "The assistant replied without an answer." });
    res.json({ answer: String(answer) });
  } catch (err) {
    const timeout = err.name === "TimeoutError" || err.name === "AbortError";
    console.error("[chat]", err.message);
    res.status(timeout ? 504 : 502).json({
      error: timeout ? "The assistant took too long to answer. Try a shorter question." : "Could not reach the assistant.",
    });
  }
});

export default router;
