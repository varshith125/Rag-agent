import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Sidebar from "./components/Sidebar.jsx";
import ChatView from "./components/ChatView.jsx";
import DocumentsView from "./components/DocumentsView.jsx";
import { useConversations } from "./hooks/useConversations.js";

export default function App() {
  const chat = useConversations();
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();

  useEffect(() => setDrawer(false), [location.pathname, chat.active?.id]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="app">
      <Sidebar chat={chat} open={drawer} onClose={() => setDrawer(false)} />
      {drawer && <div className="shade" onClick={() => setDrawer(false)} />}
      <Routes>
        <Route path="/" element={<ChatView chat={chat} onMenu={() => setDrawer(true)} />} />
        <Route path="/documents" element={<DocumentsView onMenu={() => setDrawer(true)} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
