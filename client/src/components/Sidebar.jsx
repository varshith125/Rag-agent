import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { FileText, FolderOpen, MessageSquare, Plus, Trash2 } from "lucide-react";
import { APP } from "../config.js";

export default function Sidebar({ chat, open, onClose }) {
  const navigate = useNavigate();
  const onChat = useLocation().pathname === "/";

  const startNew = () => { chat.startNew(); navigate("/"); onClose(); };
  const openConv = (id) => { chat.select(id); navigate("/"); onClose(); };

  return (
    <aside className={`side${open ? " open" : ""}`} aria-label="Navigation">
      <div className="brand">
        <div className="mark" aria-hidden="true"><FileText size={17} strokeWidth={2} /></div>
        <div>
          <b>{APP.name}</b>
          <small>{APP.tagline}</small>
        </div>
      </div>

      <nav className="nav">
        <NavLink to="/" end className="navlink"><MessageSquare size={17} />Chat</NavLink>
        <NavLink to="/documents" className="navlink"><FolderOpen size={17} />Documents</NavLink>
      </nav>

      <button className="btn new" onClick={startNew}><Plus size={16} />New conversation</button>

      <div className="group">Recent</div>
      <div className="convs">
        {chat.conversations.length === 0 && <p className="muted small pad">Your conversations will appear here.</p>}
        {chat.conversations.map((c) => (
          <div key={c.id} className={`conv${onChat && c.id === chat.active?.id ? " on" : ""}`}>
            <button className="conv-title" onClick={() => openConv(c.id)} title={c.title}>{c.title}</button>
            <button className="conv-del" onClick={() => chat.remove(c.id)} aria-label={`Delete "${c.title}"`}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>

      <p className="side-foot">Conversations are saved in this browser only.</p>
    </aside>
  );
}
