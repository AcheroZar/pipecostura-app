import * as XLSX from "xlsx";
import { buildCosturaQrCode, buildSpoolQrCode, calcPulgadas } from "./utils";

const HEADER_ALIASES = {
  area: "area",
  linea: "linea",
  spool: "spool",
  cuadernillo: "cuadernillo",
  revision: "revision",
  hoja: "hoja",
  piping_class: "piping_class",
  pipingclass: "piping_class",
  numero_costura: "numero_costura",
  n_costura: "numero_costura",
  costura: "numero_costura",
  diametro: "diametro",
  sch: "sch",
  tipo: "tipo",
  clase: "clase",
  factor: "factor",
  qr_spool: "qr_spool",
  qr_code_spool: "qr_spool",
  qr_costura: "qr_costura",
  qr_code_costura: "qr_costura",
};

const REQUIRED_HEADERS = [
  "linea",
  "spool",
  "numero_costura",
  "diametro",
  "sch",
  "tipo",
];

function normalizeHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeRow(row) {
  const normalized = {};
  Object.entries(row).forEach(([key, value]) => {
    const header = HEADER_ALIASES[normalizeHeader(key)];
    if (header) normalized[header] = value;
  });
  return normalized;
}

function isRowEmpty(row) {
  return Object.values(row).every((value) => value === undefined || value === null || String(value).trim() === "");
}

function toNumber(value, fallback = 0) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseImportFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.onload = (event) => {
      try {
        const workbook = XLSX.read(event.target.result, { type: "array" });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
        const rows = rawRows.map(normalizeRow).filter((row) => !isRowEmpty(row));

        if (!rows.length) {
          throw new Error("El archivo no contiene filas importables.");
        }

        const missingHeaders = REQUIRED_HEADERS.filter((header) =>
          rows.every((row) => row[header] === undefined || String(row[header]).trim() === ""),
        );

        if (missingHeaders.length) {
          throw new Error(`Faltan columnas requeridas: ${missingHeaders.join(", ")}`);
        }

        resolve(rows);
      } catch (error) {
        reject(error);
      }
    };
    reader.readAsArrayBuffer(file);
  });
}

export function summarizeImportRows(rows) {
  const spoolKeys = new Set(
    rows.map((row) => `${String(row.linea).trim()}::${String(row.spool).trim()}`),
  );
  return {
    spools: spoolKeys.size,
    costuras: rows.length,
  };
}

export async function importRowsToSupabase({
  rows,
  existingSpools,
  existingCosturas,
  factors,
  createSpool,
  createCostura,
}) {
  const spoolMap = new Map();
  const costuraMap = new Set();
  existingSpools.forEach((spool) => {
    spoolMap.set(`${spool.linea}::${spool.spool}`, spool);
  });
  existingCosturas.forEach((costura) => {
    costuraMap.add(`${costura.spool_id}::${String(costura.numero_costura).trim()}`);
  });

  let createdSpools = 0;
  let createdCosturas = 0;
  let skippedCosturas = 0;

  for (const row of rows) {
    const spoolKey = `${String(row.linea).trim()}::${String(row.spool).trim()}`;
    let spool = spoolMap.get(spoolKey);

    if (!spool) {
      spool = await createSpool({
        area: row.area || "",
        linea: String(row.linea).trim(),
        spool: String(row.spool).trim(),
        cuadernillo: row.cuadernillo || "",
        revision: row.revision || "",
        hoja: row.hoja || "",
        piping_class: row.piping_class || "",
        qr_code: row.qr_spool || buildSpoolQrCode(row.area, row.linea, row.spool),
      });
      spoolMap.set(spoolKey, spool);
      createdSpools += 1;
    }

    const factorFromTable =
      factors.find(
        (item) =>
          Number(item.diametro) === toNumber(row.diametro) &&
          String(item.sch).trim().toUpperCase() === String(row.sch).trim().toUpperCase(),
      )?.factor ?? null;

    const factor = row.factor !== "" && row.factor !== undefined ? toNumber(row.factor, 1) : factorFromTable ?? 1;

    const costuraKey = `${spool.id}::${String(row.numero_costura).trim()}`;
    if (costuraMap.has(costuraKey)) {
      skippedCosturas += 1;
      continue;
    }

    await createCostura({
      spool_id: spool.id,
      numero_costura: String(row.numero_costura).trim(),
      diametro: toNumber(row.diametro),
      sch: String(row.sch).trim(),
      tipo: String(row.tipo).trim().toUpperCase(),
      clase: String(row.clase || "SW").trim().toUpperCase(),
      factor,
      pulgadas: calcPulgadas(toNumber(row.diametro), factor, String(row.tipo).trim().toUpperCase()),
      estado: "PENDIENTE",
      qr_code: row.qr_costura || buildCosturaQrCode(row.area, row.linea, row.spool, row.numero_costura),
    });

    costuraMap.add(costuraKey);
    createdCosturas += 1;
  }

  return {
    createdSpools,
    createdCosturas,
    skippedCosturas,
  };
}
