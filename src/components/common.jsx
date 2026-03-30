import { ESTADO_META } from "../lib/utils";

export function Icon({ name, size = 18 }) {
  const icons = {
    home: "M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10",
    stats: "M18 20V10 M12 20V4 M6 20v-6",
    cut: "M6 2v6 M18 2v6 M12 2v6 M3 8h18 M3 12h18 M3 16h18 M6 18v4 M18 18v4 M12 18v4",
    qr: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M19 14v3 M14 19h3 M19 19v2 M21 19h-2",
    plus: "M12 5v14 M5 12h14",
    back: "M19 12H5 M12 19l-7-7 7-7",
    search: "M11 17A6 6 0 1 0 11 5a6 6 0 0 0 0 12z M21 21l-4.35-4.35",
    logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9",
    weld: "M12 2L2 7l10 5 10-5-10-5z M2 17l10 5 10-5 M2 12l10 5 10-5",
    refresh: "M23 4v6h-6 M1 20v-6h6 M3.51 9a9 9 0 0 1 14.85-3.36L23 10 M1 14l4.64 4.36A9 9 0 0 0 20.49 15",
    download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
    folder: "M3 6h6l2 2h10v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    trash: "M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 10v6 M14 10v6",
    edit: "M4 20h4l10-10-4-4L4 16v4 M14 6l4 4",
    process: "M5 7h6 M13 7l2 2-2 2 M13 17H7 M11 15l-2 2 2 2 M5 12h14",
    close: "M6 6l12 12 M18 6L6 18",
  };

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {(icons[name] || "").split(" M").map((d, index) => (
        <path key={index} d={index === 0 ? d : `M${d}`} />
      ))}
    </svg>
  );
}

export function Spinner() {
  return (
    <div className="spinner-wrap">
      <div className="spinner" />
    </div>
  );
}

export function Toast({ toast }) {
  if (!toast) return null;
  return <div className={`toast ${toast.type === "error" ? "error" : ""}`}>{toast.msg}</div>;
}

export function EstadoBadge({ estado }) {
  const meta = ESTADO_META[estado] || ESTADO_META.PENDIENTE;
  return (
    <span className="badge" style={{ background: meta.bg, color: meta.color, borderColor: `${meta.color}33` }}>
      {meta.label}
    </span>
  );
}

export function ScreenWrapper({ title, onBack, children }) {
  return (
    <div className="screen-wrapper">
      <div className="screen-header">
        <button className="icon-button plain" onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <span>{title}</span>
      </div>
      <div className="screen-body">{children}</div>
    </div>
  );
}

export function Section({ title, children, actions }) {
  return (
    <div className="card">
      <div className="section-top">
        <h3>{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Row({ label, value }) {
  return (
    <div className="row">
      <span>{label}</span>
      <strong>{value || "-"}</strong>
    </div>
  );
}
