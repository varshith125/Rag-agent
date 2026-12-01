import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";

const STORE = "rag.conversations";
const ACTIVE = "rag.active";

const load = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
const titleFrom = (text) => (text.length > 52 ? `${text.slice(0, 52).trim()}…` : text);

export function useConversations() {
  const [conversations, setConversations] = useState(() => load(STORE, []));
  const [activeId, setActiveId] = useState(() => load(ACTIVE, null));
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(conversations));
      localStorage.setItem(ACTIVE, JSON.stringify(activeId));
    } catch {}
  }, [conversations, activeId]);

  const active = conversations.find((c) => c.id === activeId) || null;
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  const update = (id, fn) => setConversations((list) => list.map((c) => (c.id === id ? fn(c) : c)));

  const send = useCallback(async (raw) => {
    const text = raw.trim();
    if (!text || busyId) return;

    let conv = conversations.find((c) => c.id === activeId);
    if (!conv) {
      conv = { id: uid(), sessionId: uid(), title: titleFrom(text), messages: [], updatedAt: Date.now() };
      setConversations((list) => [...list, conv]);
      setActiveId(conv.id);
    }
    const id = conv.id;
    update(id, (c) => ({
      ...c,
      messages: [...c.messages.filter((m) => m.role !== "error"), { id: uid(), role: "user", text }],
      updatedAt: Date.now(),
    }));
    setBusyId(id);

    try {
      const { answer } = await api.chat(conv.sessionId, text);
      update(id, (c) => ({ ...c, messages: [...c.messages, { id: uid(), role: "assistant", text: answer }], updatedAt: Date.now() }));
    } catch (err) {
      update(id, (c) => ({ ...c, messages: [...c.messages, { id: uid(), role: "error", text: err.message, retry: text }] }));
    } finally {
      setBusyId(null);
    }
  }, [conversations, activeId, busyId]);

  const retry = useCallback((message) => {
    if (!active) return;
    update(active.id, (c) => {
      const msgs = c.messages.filter((m) => m.role !== "error");
      if (msgs.at(-1)?.role === "user") msgs.pop();
      return { ...c, messages: msgs };
    });
    setTimeout(() => send(message.retry), 0);
  }, [active, send]);

  return {
    conversations: sorted,
    active,
    busy: busyId !== null && busyId === activeId,
    anyBusy: busyId !== null,
    send,
    retry,
    startNew: () => setActiveId(null),
    select: (id) => setActiveId(id),
    remove: (id) => {
      setConversations((list) => list.filter((c) => c.id !== id));
      if (id === activeId) setActiveId(null);
    },
  };
}
