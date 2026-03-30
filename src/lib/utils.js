export const MULTIPLIERS = { LET: 2, BP: 2, SW: 1, BW: 1 };

export const ESTADO_META = {
  PENDIENTE: { label: "Pendiente", color: "#64748b", bg: "#f1f5f9" },
  ARMADA: { label: "Armada", color: "#b45309", bg: "#fef3c7" },
  SOLDADA: { label: "Soldada", color: "#047857", bg: "#d1fae5" },
  EN_INSPECCION: { label: "En inspeccion", color: "#1d4ed8", bg: "#dbeafe" },
  RECHAZADA: { label: "Rechazada", color: "#b91c1c", bg: "#fee2e2" },
  REPARADA: { label: "Reparada", color: "#7c3aed", bg: "#ede9fe" },
};

export function calcPulgadas(diametro, factor, tipo) {
  return Number((Number(diametro) * Number(factor) * (MULTIPLIERS[tipo] ?? 1)).toFixed(2));
}

function cleanQrPart(value, fallback) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  return text.replace(/\s+/g, "_").replace(/[^\w.-]/g, "-");
}

export function buildSpoolQrCode(area, linea, spool) {
  return [
    "spool",
    cleanQrPart(area, "sin-area"),
    cleanQrPart(linea, "sin-linea"),
    cleanQrPart(spool, "sin-spool"),
  ].join(":");
}

export function buildCosturaQrCode(area, linea, spool, costura) {
  return [
    "costura",
    cleanQrPart(area, "sin-area"),
    cleanQrPart(linea, "sin-linea"),
    cleanQrPart(spool, "sin-spool"),
    cleanQrPart(costura, "sin-costura"),
  ].join(":");
}

export function getCurrentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return {
    desde: `${year}-${month}-01`,
    hasta: `${year}-${month}-${day}`,
  };
}

export function formatDateDisplay(value) {
  if (!value) return "-";
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, year, month, day] = match;
    return `${day}/${month}/${year}`;
  }

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function toErrorMessage(error) {
  if (!error) return "Error desconocido";
  if (typeof error === "string") return error;
  return error.message || "Error desconocido";
}
