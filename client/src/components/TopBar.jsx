import { Menu } from "lucide-react";

export default function TopBar({ title, onMenu, children }) {
  return (
    <header className="top">
      <button className="icon menu" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
      <h1>{title}</h1>
      {children}
    </header>
  );
}
