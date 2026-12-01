import { Router } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { config } from "../lib/config.js";
import { requireAdmin } from "../lib/auth.js";
import { listDocuments, deleteDocument } from "../lib/supabase.js";

const router = Router();

const ALLOWED = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "text/plain": ".txt",
  "text/markdown": ".md",
  "text/csv": ".csv",
};
const EXT_RE = /\.(pdf|docx|txt|md|csv)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok = ALLOWED[file.mimetype] || EXT_RE.test(file.originalname);
    cb(ok ? null : Object.assign(new Error("Only PDF, DOCX, TXT, MD and CSV files are supported."), { status: 415 }), ok);
  },
});

router.use(requireAdmin);

router.get("/verify", (_req, res) => res.json({ ok: true }));

router.get("/", async (_req, res) => {
  try {
    res.json({ documents: await listDocuments() });
  } catch (err) {
    console.error("[documents:list]", err.message);
    const hint = err.status === 404
      ? "The documents_summary view is missing. Run supabase/schema.sql in the Supabase SQL editor."
      : "Could not load documents from Supabase.";
    res.status(502).json({ error: hint });
  }
});

router.post("/", (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    res.status(tooBig ? 413 : err.status || 400).json({
      error: tooBig ? `Files can be up to ${config.maxUploadMb} MB.` : err.message,
    });
  });
}, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose a file to upload." });

  const fileId = randomUUID();
  const fileName = req.file.originalname.normalize("NFC").slice(0, 200);
  const form = new FormData();
  form.append("file", new Blob([req.file.buffer], { type: req.file.mimetype }), fileName);
  form.append("file_id", fileId);
  form.append("file_name", fileName);

  try {
    const upstream = await fetch(config.n8nUploadUrl, {
      method: "POST",
      headers: { "x-rag-secret": config.n8nUploadSecret },
      body: form,
      signal: AbortSignal.timeout(175000),
    });
    const data = await upstream.json().catch(() => ({}));

    if (upstream.status === 401) {
      return res.status(500).json({ error: "n8n rejected the upload secret. Check N8N_UPLOAD_SECRET." });
    }
    if (!upstream.ok || data.status !== "ok") {
      return res.status(502).json({ error: data.message || "n8n could not process the file." });
    }
    res.status(201).json({ fileId, fileName, chunks: data.chunks });
  } catch (err) {
    const timeout = err.name === "TimeoutError" || err.name === "AbortError";
    console.error("[documents:upload]", err.message);
    res.status(timeout ? 504 : 502).json({
      error: timeout
        ? "Processing took longer than 3 minutes. Split the file into smaller parts."
        : "Could not reach n8n to process the file.",
    });
  }
});

router.delete("/:fileId", async (req, res) => {
  const { fileId } = req.params;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(fileId)) return res.status(400).json({ error: "Invalid file id." });
  try {
    await deleteDocument(fileId);
    res.json({ ok: true });
  } catch (err) {
    console.error("[documents:delete]", err.message);
    res.status(502).json({ error: "Could not delete the document from Supabase." });
  }
});

export default router;
