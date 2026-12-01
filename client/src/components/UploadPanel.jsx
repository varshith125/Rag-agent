import { useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Loader2, UploadCloud } from "lucide-react";
import { api } from "../api.js";

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";
const EXT = /\.(pdf|docx|txt|md|csv)$/i;
const MAX_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 20;
const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function UploadPanel({ onUploaded }) {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const [queue, setQueue] = useState([]);
  const running = queue.some((q) => q.state === "uploading" || q.state === "processing" || q.state === "waiting");

  const patch = (id, data) => setQueue((list) => list.map((q) => (q.id === id ? { ...q, ...data } : q)));

  const addFiles = async (fileList) => {
    const items = [...fileList].map((file) => {
      const problem = !EXT.test(file.name) ? "Only PDF, DOCX, TXT, MD and CSV files are supported."
        : file.size > MAX_MB * 1048576 ? `Files can be up to ${MAX_MB} MB.` : "";
      return {
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        state: problem ? "error" : "waiting",
        progress: 0,
        message: problem,
      };
    });
    setQueue((list) => [...items, ...list.filter((q) => q.state !== "done" && q.state !== "error")]);

    for (const item of items.filter((i) => i.state === "waiting")) {
      patch(item.id, { state: "uploading" });
      try {
        const res = await api.uploadDocument(item.file, (pct) =>
          patch(item.id, pct >= 100 ? { progress: 100, state: "processing" } : { progress: pct })
        );
        patch(item.id, { state: "done", message: `${res.chunks ?? "Several"} chunks indexed` });
        onUploaded();
      } catch (err) {
        patch(item.id, { state: "error", message: err.message });
      }
    }
  };

  return (
    <section className="card upload">
      <div
        className={`drop${drag ? " drag" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}
      >
        <UploadCloud size={26} strokeWidth={1.6} className="drop-icon" />
        <p><b>Drop files here</b> or choose them from your computer</p>
        <p className="muted small">PDF, DOCX, TXT, MD or CSV, up to {MAX_MB} MB each. Text-based PDFs only; scanned pages can't be read.</p>
        <button className="btn" onClick={() => inputRef.current?.click()} disabled={running}>Choose files</button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => { if (e.target.files.length) addFiles(e.target.files); e.target.value = ""; }}
        />
      </div>

      {queue.length > 0 && (
        <ul className="queue">
          {queue.map((q) => (
            <li key={q.id} className={`qitem ${q.state}`}>
              <span className="qicon" aria-hidden="true">
                {q.state === "done" ? <CheckCircle2 size={18} />
                  : q.state === "error" ? <AlertCircle size={18} />
                  : <Loader2 size={18} className="spin" />}
              </span>
              <div className="qbody">
                <div className="qline">
                  <span className="qname">{q.file.name}</span>
                  <span className="muted small nowrap">{fmtSize(q.file.size)}</span>
                </div>
                {q.state === "uploading" && <div className="bar"><i style={{ width: `${q.progress}%` }} /></div>}
                <span className="small qmsg">
                  {q.state === "waiting" && "Waiting"}
                  {q.state === "uploading" && `Uploading ${q.progress}%`}
                  {q.state === "processing" && "Reading, chunking and embedding. Large files take up to a minute."}
                  {(q.state === "done" || q.state === "error") && q.message}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
