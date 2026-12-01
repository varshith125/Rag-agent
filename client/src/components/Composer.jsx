import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { APP } from "../config.js";

export default function Composer({ onSend, disabled }) {
  const [value, setValue] = useState("");
  const ref = useRef(null);
  const tooLong = value.length > APP.maxChars;
  const canSend = !disabled && value.trim() && !tooLong;

  useEffect(() => {
    const el = ref.current;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  useEffect(() => { if (!disabled) ref.current?.focus(); }, [disabled]);

  const submit = (e) => {
    e?.preventDefault();
    if (!canSend) return;
    onSend(value);
    setValue("");
  };

  return (
    <div className="dock">
      <form className="composer" onSubmit={submit}>
        <label htmlFor="question" className="sr-only">Your question</label>
        <textarea
          id="question"
          ref={ref}
          rows={1}
          value={value}
          placeholder="Ask a question about your documents"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
          }}
        />
        <button className="send" type="submit" disabled={!canSend} aria-label="Send question">
          <ArrowUp size={18} strokeWidth={2.4} />
        </button>
      </form>
      <div className="hint">
        <span>Enter to send, Shift + Enter for a new line</span>
        <span className={tooLong ? "over" : ""}>{value.length} / {APP.maxChars}</span>
      </div>
    </div>
  );
}
