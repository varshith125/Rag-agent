import https from "node:https";
import dns from "node:dns";
import { config } from "./config.js";

function headers(extra = {}) {
  const h = { apikey: config.supabaseKey, ...extra };
  // Legacy JWT keys (eyJ...) also go in the Authorization header; new sb_secret_ keys only need apikey.
  if (config.supabaseKey?.startsWith("eyJ")) h.Authorization = `Bearer ${config.supabaseKey}`;
  return h;
}

// Some internet providers answer DNS lookups for supabase.co with a fake address,
// which breaks every request. We look the address up over DNS-over-HTTPS (encrypted,
// so the provider cannot change it) and fall back to normal DNS if that fails.
const dohCache = new Map();

async function resolveWithDoh(host) {
  const cached = dohCache.get(host);
  if (cached && cached.expires > Date.now()) return cached.ip;
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
    { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) },
  );
  const data = await res.json();
  const record = (data.Answer || []).find((r) => r.type === 1);
  if (!record) throw new Error(`No DNS-over-HTTPS answer for ${host}`);
  dohCache.set(host, { ip: record.data, expires: Date.now() + Math.max(record.TTL || 0, 60) * 1000 });
  return record.data;
}

function lookup(host, options, callback) {
  if (typeof options === "function") [callback, options] = [options, {}];
  resolveWithDoh(host)
    .then((ip) => (options.all ? callback(null, [{ address: ip, family: 4 }]) : callback(null, ip, 4)))
    .catch(() => dns.lookup(host, options, callback));
}

function request(path, options = {}) {
  const url = new URL(`${config.supabaseUrl}/rest/v1/${path}`);
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: options.method || "GET", headers: headers(options.headers), lookup, timeout: 20000 },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            const err = new Error(`Supabase ${res.statusCode}: ${body.slice(0, 300)}`);
            err.status = res.statusCode;
            return reject(err);
          }
          if (res.statusCode === 204 || !body) return resolve(null);
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Supabase request timed out")));
    req.on("error", reject);
    req.end();
  });
}

export function listDocuments() {
  return request("documents_summary?select=*&order=uploaded_at.desc");
}

export function deleteDocument(fileId) {
  return request(`documents?metadata->>file_id=eq.${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
}
