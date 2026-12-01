import { useCallback, useEffect, useState } from "react";
import { FileText, LogOut, RefreshCw } from "lucide-react";
import TopBar from "./TopBar.jsx";
import AdminGate from "./AdminGate.jsx";
import UploadPanel from "./UploadPanel.jsx";
import { api, adminKey } from "../api.js";

const fmtDate = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};
const sourceLabel = (s) => (s === "website-upload" ? "Uploaded" : s === "blob" || s === "google-drive" ? "Google Drive" : s || "Other");

export default function DocumentsView({ onMenu }) {
  const [unlocked, setUnlocked] = useState(() => !!adminKey.get());
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const lock = () => { adminKey.clear(); setUnlocked(false); setDocs([]); };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { documents } = await api.listDocuments();
      setDocs(documents || []);
    } catch (err) {
      if (err.status === 401) return lock();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (unlocked) load(); }, [unlocked, load]);

  const remove = async (fileId) => {
    setDeletingId(fileId);
    try {
      await api.deleteDocument(fileId);
      setDocs((list) => list.filter((d) => d.file_id !== fileId));
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
      setConfirmId(null);
    }
  };

  const totalChunks = docs.reduce((n, d) => n + (Number(d.chunks) || 0), 0);

  return (
    <main className="main">
      <TopBar title="Documents" onMenu={onMenu}>
        {unlocked && (
          <>
            <button className="icon" onClick={load} aria-label="Refresh list" disabled={loading}>
              <RefreshCw size={18} className={loading ? "spin" : ""} />
            </button>
            <button className="icon" onClick={lock} aria-label="Lock documents"><LogOut size={18} /></button>
          </>
        )}
      </TopBar>

      <div className="scroll">
        {!unlocked ? (
          <AdminGate onUnlock={() => setUnlocked(true)} />
        ) : (
          <div className="page">
            <div className="page-head">
              <h2>Knowledge base</h2>
              <p className="muted">
                {docs.length
                  ? `${docs.length} ${docs.length === 1 ? "file" : "files"}, ${totalChunks.toLocaleString()} searchable chunks`
                  : "Files you add here become searchable in the chat."}
              </p>
            </div>

            <UploadPanel onUploaded={load} />

            {error && <div className="alert" role="alert"><span>{error}</span><button onClick={load}>Try again</button></div>}

            <section className="card">
              <div className="card-head"><h3>Indexed files</h3></div>
              {loading && docs.length === 0 ? (
                <p className="muted pad-lg">Loading files…</p>
              ) : docs.length === 0 ? (
                <div className="empty">
                  <FileText size={22} strokeWidth={1.6} />
                  <p>No files yet. Upload a PDF above to start asking questions about it.</p>
                </div>
              ) : (
                <table className="docs">
                  <thead>
                    <tr><th>File</th><th>Source</th><th className="num">Chunks</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr>
                  </thead>
                  <tbody>
                    {docs.map((d) => (
                      <tr key={d.file_id ?? d.file_name}>
                        <td data-l="File"><span className="file"><FileText size={16} />{d.file_name}</span></td>
                        <td data-l="Source"><span className="tag">{sourceLabel(d.source)}</span></td>
                        <td data-l="Chunks" className="num">{Number(d.chunks).toLocaleString()}</td>
                        <td data-l="Added" className="nowrap">{fmtDate(d.uploaded_at)}</td>
                        <td className="actions">
                          {!d.file_id ? null : confirmId === d.file_id ? (
                            <span className="confirm">
                              <button className="link danger" onClick={() => remove(d.file_id)} disabled={deletingId === d.file_id}>
                                {deletingId === d.file_id ? "Deleting…" : "Delete"}
                              </button>
                              <button className="link" onClick={() => setConfirmId(null)}>Cancel</button>
                            </span>
                          ) : (
                            <button className="link" onClick={() => setConfirmId(d.file_id)}>Remove</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
