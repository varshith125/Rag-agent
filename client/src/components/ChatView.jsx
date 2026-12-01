import { useEffect, useRef } from "react";
import TopBar from "./TopBar.jsx";
import Composer from "./Composer.jsx";
import { AssistantMessage, ErrorMessage, Thinking, UserMessage } from "./Message.jsx";
import { APP } from "../config.js";

export default function ChatView({ chat, onMenu }) {
  const scrollRef = useRef(null);
  const messages = chat.active?.messages ?? [];

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, chat.busy, chat.active?.id]);

  return (
    <main className="main">
      <TopBar title={chat.active?.title ?? "New conversation"} onMenu={onMenu} />
      <div className="scroll" ref={scrollRef}>
        {messages.length === 0 ? (
          <section className="hello">
            <h2>{APP.heading}</h2>
            <p>{APP.intro}</p>
            <div className="ideas">
              {APP.suggestions.map((s) => (
                <button key={s.q} className="idea" onClick={() => chat.send(s.q)} disabled={chat.anyBusy}>
                  <b>{s.q}</b><span>{s.d}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div className="thread" aria-live="polite">
            {messages.map((m) =>
              m.role === "user" ? <UserMessage key={m.id} text={m.text} />
              : m.role === "assistant" ? <AssistantMessage key={m.id} text={m.text} />
              : <ErrorMessage key={m.id} message={m} onRetry={chat.retry} />
            )}
            {chat.busy && <Thinking />}
          </div>
        )}
      </div>
      <Composer onSend={chat.send} disabled={chat.anyBusy} />
    </main>
  );
}
