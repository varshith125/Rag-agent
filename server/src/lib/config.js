import "dotenv/config";

const required = [
  "N8N_CHAT_URL",
  "N8N_UPLOAD_URL",
  "N8N_UPLOAD_SECRET",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_KEY",
  "ADMIN_PASSWORD",
];

export const config = {
  port: Number(process.env.PORT) || 8080,
  n8nChatUrl: process.env.N8N_CHAT_URL,
  n8nUploadUrl: process.env.N8N_UPLOAD_URL,
  n8nUploadSecret: process.env.N8N_UPLOAD_SECRET,
  supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\/+$/, "").replace(/\/rest\/v1$/, ""),
  supabaseKey: process.env.SUPABASE_SERVICE_KEY,
  adminPassword: process.env.ADMIN_PASSWORD,
  // Vercel rejects function requests over 4.5 MB, so uploads default to 4 MB there.
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || (process.env.VERCEL ? 4 : 20),
};

export const missingConfig = required.filter((key) => !process.env[key]);
