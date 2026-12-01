import { useState } from "react";
import { Lock } from "lucide-react";
import { api, adminKey } from "../api.js";

export default function AdminGate({ onUnlock }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!value) return setError("Enter the admin password.");
    setChecking(true);
    setError("");
    try {
      await api.verifyAdmin(value);
      adminKey.set(value);
      onUnlock();
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="gate">
      <form className="card gate-card" onSubmit={submit}>
        <div className="gate-icon" aria-hidden="true"><Lock size={18} /></div>
        <h2>Manage documents</h2>
        <p className="muted">Uploading and deleting files needs the admin password set on the server.</p>
        <label htmlFor="admin-pass">Admin password</label>
        <input
          id="admin-pass"
          type="password"
          autoComplete="current-password"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(""); }}
          aria-invalid={!!error}
          aria-describedby={error ? "admin-err" : undefined}
        />
        {error && <p id="admin-err" className="field-error">{error}</p>}
        <button className="btn primary block" disabled={checking}>{checking ? "Checking…" : "Unlock"}</button>
      </form>
    </div>
  );
}
