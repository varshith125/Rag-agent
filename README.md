# Notes Assistant: a full-stack RAG system

Ask questions about your own documents. Upload PDFs, Word files, text or CSV; the app splits them into chunks, embeds them with OpenAI, stores them in Supabase (pgvector), and an AI agent answers questions by retrieving the most relevant chunks.

## Architecture

```
Browser (React)
   │  /api/chat, /api/documents
   ▼
Express server ──────────────► n8n Cloud
   │  (holds all secrets)        ├─ Chat webhook → AI Agent (OpenAI) + Simple Memory
   │                             │                    └─ tool: Supabase vector search
   │                             └─ Upload webhook → Loader → Splitter → Embeddings → Supabase
   ▼
Supabase (list / delete files via REST)
```

The browser never sees an API key. Every secret lives in the server's environment variables.

| Folder | What it is |
|---|---|
| `client/` | React 18 + Vite. Chat page with conversations, Documents page with upload, list and delete. |
| `server/` | Express API. Proxies chat to n8n, forwards uploads to n8n, reads and deletes files in Supabase, and serves the built React app. |
| `supabase/schema.sql` | Table, search function, per-file summary view and security grants. |
| `n8n/rag-workflow.json` | Your n8n workflow, exported. Import it into any n8n instance. |

## 1. One-time setup

### Supabase
1. Open your project, go to **SQL Editor > New query**, paste `supabase/schema.sql` and click **Run**.
   It is safe to run on your existing database: it keeps your data and adds the `created_at` column, the `documents_summary` view and the security grants the app needs.
2. From **Project Settings > API Keys**, copy the secret key (`sb_secret_...`).

### n8n
Your workflow on `venkata.app.n8n.cloud` already has the upload webhook and is published. Nothing to do.
To set it up on a different n8n instance: **Workflows > Import from file**, choose `n8n/rag-workflow.json`, select your Supabase, Google Drive and OpenAI credentials on the nodes, put your secret in **Check Upload Secret**, then **Publish**.

## 2. Run locally

Requires Node.js 18.17 or newer.

```bash
npm run install:all
```

Open `server/.env` and fill in the two values still marked `paste-...`/`choose-...`:
- `SUPABASE_SERVICE_KEY`: your Supabase secret key
- `ADMIN_PASSWORD`: any long password; you type it on the Documents page

Then, in two terminals:

```bash
npm run dev:server     # API on http://localhost:8080
npm run dev:client     # App on http://localhost:5173
```

Open http://localhost:5173.

To try the production build locally: `npm run build && npm start`, then open http://localhost:8080.

## 3. Put it live (Render, free tier)

1. Push this folder to a **new GitHub repository**. `server/.env` is git-ignored, so your secrets are not uploaded. Check that before pushing.
2. Go to render.com > **New > Blueprint**, connect the repository. Render reads `render.yaml`.
3. When it asks for environment variables, paste the same values as in `server/.env`:
   `N8N_CHAT_URL`, `N8N_UPLOAD_URL`, `N8N_UPLOAD_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ADMIN_PASSWORD`.
4. Click **Apply**. After the build finishes you get a URL like `https://rag-system.onrender.com`.
5. Check `https://your-app.onrender.com/api/health` shows `{"ok":true,"missing":[]}`.

The free Render plan sleeps after 15 minutes without traffic; the first request after that takes about 30 seconds.

### Or: Vercel
1. On vercel.com, **Add New > Project** and import the repository. Leave Root Directory as `./` and the build settings empty: `vercel.json` sets them.
2. Under **Environment Variables**, add `N8N_CHAT_URL`, `N8N_UPLOAD_URL`, `N8N_UPLOAD_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ADMIN_PASSWORD`.
3. Click **Deploy**, then check `https://your-app.vercel.app/api/health`.

On Vercel the API runs as a serverless function (`api/index.js`). Vercel rejects requests over 4.5 MB, so uploads are limited to 4 MB there.

### Or: your own server (AWS EC2, alongside other apps)
Uses PM2 to keep the app running and nginx to route a subdomain to it. Needs Node.js 18.17+.

```bash
git clone https://github.com/varshith125/Rag-agent.git ~/rag-agent && cd ~/rag-agent
nano server/.env                  # paste your values; set PORT to a free port, e.g. 8081
npm run build
sudo npm install -g pm2           # skip if PM2 is already installed
pm2 start ecosystem.config.cjs && pm2 save
curl http://localhost:8081/api/health
```

Then either open the port in the EC2 security group (`http://<server-ip>:8081`), or set up a subdomain with `deploy/nginx-rag-agent.conf` (instructions inside). To update later: `git pull && npm run build && pm2 restart rag-agent`.

Any Node host works the same way (Railway, Fly.io, a VPS): build command `npm run build`, start command `npm start`, same environment variables.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | none | Shows whether every environment variable is set |
| POST | `/api/chat` | none, 20 requests/min per IP | `{ sessionId, message }` → `{ answer }` |
| GET | `/api/documents` | `x-admin-key` | Files in the knowledge base |
| POST | `/api/documents` | `x-admin-key` | Multipart upload, field `file` |
| DELETE | `/api/documents/:fileId` | `x-admin-key` | Removes every chunk of a file |

## Security notes
- Keep the n8n **Check Upload Secret** value and `N8N_UPLOAD_SECRET` identical, and private. Anyone with it can add documents.
- The n8n chat webhook URL is still public. The app hides it, but if it leaks, anyone could call it directly. To lock it, add Basic Auth on the chat trigger in n8n and send the header from `server/src/routes/chat.js`.
- Simple Memory lives inside n8n and resets when n8n restarts. For lasting memory, swap it for Postgres Chat Memory pointed at Supabase.
- Conversations are stored in each visitor's browser (localStorage), not on the server.

## Customise
- App name, headline and suggested questions: `client/src/config.js`
- Colours and fonts: the variables at the top of `client/src/styles.css`
- Upload size limit: `MAX_UPLOAD_MB` (n8n Cloud stops runs after 180 seconds, so very large files may time out)
