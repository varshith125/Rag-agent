import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, FileText } from "lucide-react";

const mdComponents = {
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
};

export function UserMessage({ text }) {
  return <div className="msg user"><div className="bubble">{text}</div></div>;
}

export function AssistantMessage({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <div className="msg">
      <div className="avatar" aria-hidden="true"><FileText size={15} /></div>
      <div className="answer">
        <div className="prose">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>{text}</ReactMarkdown>
        </div>
        <div className="tools">
          <button className="tool" onClick={copy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Thinking() {
  return (
    <div className="msg">
      <div className="avatar" aria-hidden="true"><FileText size={15} /></div>
      <div className="typing" role="status" aria-label="Searching your documents">
        <i /><i /><i /><span>Searching your documents</span>
      </div>
    </div>
  );
}

export function ErrorMessage({ message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <span>{message.text}</span>
      <button onClick={() => onRetry(message)}>Try again</button>
    </div>
  );
}
