import React, { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { T } from "./tokens";
import { cn } from "@breedhub/shared";
import { initials } from "@breedhub/shared";

export type Variant = "cyan" | "gold" | "ghost" | "violet" | "rose" | "green" | "danger";
export type Size = "sm" | "md" | "lg";

export function Button({
  variant = "cyan",
  size = "md",
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button className={cn("btn", `btn-${variant}`, `btn-${size}`, className)} {...rest}>
      {children}
    </button>
  );
}

export function Card({
  children,
  style,
  className,
  onClick,
}: {
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div className={cn("card", className)} style={style} onClick={onClick}>
      {children}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label className="field">{label}</label>
      {children}
      {hint && <p style={{ fontSize: 11, color: T.muted, marginTop: 4 }}>{hint}</p>}
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className, ...rest } = props;
  return <input className={cn("input", className)} {...rest} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className, ...rest } = props;
  return <textarea className={cn("textarea", className)} {...rest} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { className, children, ...rest } = props;
  return (
    <select className={cn("select", className)} {...rest}>
      {children}
    </select>
  );
}

export function Badge({
  variant = "cyan",
  children,
  className,
}: {
  variant?: "cyan" | "gold" | "violet" | "green" | "rose" | "muted";
  children: ReactNode;
  className?: string;
}) {
  return <span className={cn("badge", `badge-${variant}`, className)}>{children}</span>;
}

export function Avatar({
  name,
  url,
  size = 36,
  style,
  className,
}: {
  name: string;
  url?: string | null;
  size?: number;
  style?: CSSProperties;
  className?: string;
}) {
  const fontSize = Math.round(size * 0.42);
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        width={size}
        height={size}
        className={cn("avatar-circle", className)}
        style={{ width: size, height: size, ...style }}
      />
    );
  }
  return (
    <div
      className={cn("avatar-circle", className)}
      style={{ width: size, height: size, fontSize, ...style }}
    >
      {initials(name || "?")}
    </div>
  );
}

export function Tabs({
  items,
  active,
  onChange,
  style,
  className,
}: {
  items: Array<{ id: string; label: ReactNode }>;
  active: string;
  onChange: (id: string) => void;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <div
      className={cn("tabs", className)}
      style={{ display: "flex", gap: 4, overflowX: "auto", ...style }}
    >
      {items.map((t) => (
        <button key={t.id} className={cn("tab", active === t.id && "active")} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  children,
  maxWidth = 520,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal slide-up" style={{ maxWidth }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function Spinner({ size = 20, color = T.cyan }: { size?: number; color?: string }) {
  return (
    <span
      className="spinner"
      style={{
        width: size,
        height: size,
        display: "inline-block",
        border: `2px solid ${color}22`,
        borderTopColor: color,
        borderRadius: "50%",
        animation: "spin 0.8s linear infinite",
      }}
    />
  );
}

export function LoadingBlock({ height = 200 }: { height?: number }) {
  return <div className="card shimmer" style={{ height, marginBottom: 12 }} />;
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {icon ? <div className="icon">{icon}</div> : null}
      <p style={{ color: T.text, fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{title}</p>
      {hint && <p style={{ fontSize: 13, lineHeight: 1.6 }}>{hint}</p>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

export function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className={cn("toggle", on && "on")} onClick={() => onChange(!on)} aria-pressed={on} />
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      className="slide-up"
      style={{
        background: "rgba(255,77,106,0.12)",
        border: "1px solid rgba(255,77,106,0.4)",
        borderRadius: 10,
        padding: "10px 14px",
        color: T.rose,
        fontSize: 13,
        marginBottom: 12,
      }}
    >
      {message}
    </div>
  );
}

export function KeyValue({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "8px 0",
        borderBottom: `1px solid ${T.border}`,
        gap: 12,
      }}
    >
      <span style={{ fontSize: 13, color: T.muted }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600, textAlign: "right" }}>{value}</span>
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  accent = T.cyan,
  sub,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  accent?: string;
  sub?: ReactNode;
}) {
  return (
    <Card style={{ padding: 16 }}>
      {icon ? <div style={{ display: "flex", marginBottom: 6 }}>{icon}</div> : null}
      <div style={{ color: T.muted, fontSize: 12 }}>{label}</div>
      <div className="font-display" style={{ fontSize: 24, fontWeight: 700, color: accent, margin: "4px 0" }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 12, color: T.muted }}>{sub}</div>}
    </Card>
  );
}

export function SectionHeader({
  title,
  sub,
  action,
}: {
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginBottom: 16, gap: 12 }}>
      <div>
        <div className="font-display" style={{ fontSize: 20, fontWeight: 700 }}>
          {title}
        </div>
        {sub && <div style={{ color: T.muted, fontSize: 13, marginTop: 2 }}>{sub}</div>}
      </div>
      <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>{action}</div>
    </div>
  );
}

export function Chip({
  children,
  onClick,
  active,
}: {
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "6px 14px",
        borderRadius: 20,
        border: `1px solid ${active ? T.cyan : T.border}`,
        background: active ? "rgba(0,212,255,0.1)" : T.surface,
        color: active ? T.cyan : T.text,
        cursor: onClick ? "pointer" : "default",
        fontSize: 13,
        transition: "all 0.2s",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

export function useToast() {
  const [toast, setToast] = useState<string | null>(null);
  const show = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3200);
  };
  return {
    toast,
    show,
  };
}

export function ToastBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      className="slide-up"
      style={{
        position: "fixed",
        bottom: 100,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 2000,
        background: T.panel,
        border: `1px solid ${T.cyan}66`,
        borderRadius: 12,
        padding: "12px 20px",
        fontSize: 14,
        color: T.text,
        boxShadow: "0 8px 40px rgba(0,0,0,0.5)",
        maxWidth: "90vw",
        textAlign: "center",
      }}
    >
      {message}
    </div>
  );
}

export { T, initials };