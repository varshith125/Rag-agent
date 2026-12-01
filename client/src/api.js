const ADMIN_KEY = "rag.adminKey";

export const adminKey = {
  get: () => { try { return sessionStorage.getItem(ADMIN_KEY) || ""; } catch { return ""; } },
  set: (v) => { try { sessionStorage.setItem(ADMIN_KEY, v); } catch {} },
  clear: () => { try { sessionStorage.removeItem(ADMIN_KEY); } catch {} },
};

async function request(path, { method = "GET", body, admin = false, key } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (admin) headers["x-admin-key"] = key ?? adminKey.get();

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw Object.assign(new Error("Could not reach the server. Check your connection."), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status}).`), { status: res.status });
  return data;
}

export const api = {
  chat: (sessionId, message) => request("/chat", { method: "POST", body: { sessionId, message } }),
  verifyAdmin: (key) => request("/documents/verify", { admin: true, key }),
  listDocuments: () => request("/documents", { admin: true }),
  deleteDocument: (fileId) => request(`/documents/${encodeURIComponent(fileId)}`, { method: "DELETE", admin: true }),

  uploadDocument(file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("file", file);
      xhr.open("POST", "/api/documents");
      xhr.setRequestHeader("x-admin-key", adminKey.get());
      xhr.timeout = 200000;
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
      xhr.upload.onload = () => onProgress?.(100);
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(Object.assign(new Error(data.error || `Upload failed (${xhr.status}).`), { status: xhr.status }));
      };
      xhr.onerror = () => reject(new Error("Could not reach the server."));
      xhr.ontimeout = () => reject(new Error("The upload timed out."));
      xhr.send(form);
    });
  },
};
