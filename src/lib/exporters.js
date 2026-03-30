import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";

export function exportCorteExcel({ rows, desde, hasta }) {
  const detailRows = rows.map((row) => ({
    Costura: row.numero_costura,
    Estado: row.estado,
    Linea: row.spools?.linea || "",
    Spool: row.spools?.spool || "",
    Diametro: row.diametro,
    SCH: row.sch,
    Tipo: row.tipo,
    Canista: row.canista || "",
    Soldador_1: row.soldador_1 || "",
    Soldador_2: row.soldador_2 || "",
    Pulgadas: row.pulgadas || 0,
    Pulgadas_Soldador_1: row.pulgadas_soldador_1 || 0,
    Pulgadas_Soldador_2: row.pulgadas_soldador_2 || 0,
    Fecha_Armado: row.fecha_armado || "",
    Fecha_Soldadura: row.fecha_soldadura || "",
  }));

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(workbook, worksheet, "Corte");
  XLSX.writeFile(workbook, `achero_corte_${desde}_${hasta}.xlsx`);
}

export function exportCortePdf({ rows, desde, hasta }) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  let y = 40;

  doc.setFontSize(18);
  doc.text("ACHERO V3 - Corte quincenal", 40, y);
  y += 22;
  doc.setFontSize(11);
  doc.text(`Periodo: ${desde} a ${hasta}`, 40, y);
  y += 26;

  rows.forEach((row, index) => {
    const line = [
      `${index + 1}. ${row.numero_costura}`,
      `Linea ${row.spools?.linea || "-"}`,
      `Spool ${row.spools?.spool || "-"}`,
      `${row.pulgadas || 0} pulg`,
      row.soldador_1 || "Sin soldador",
      row.fecha_soldadura || "-",
    ].join(" | ");

    if (y > 780) {
      doc.addPage();
      y = 40;
    }

    doc.text(line, 40, y, { maxWidth: 515 });
    y += 18;
  });

  doc.save(`achero_corte_${desde}_${hasta}.pdf`);
}

export function printQrLabels({ title, labels }) {
  if (!labels?.length) return;

  const labelMarkup = labels.map((label) => {
    const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, { value: label.code, size: 104, includeMargin: true }));
    return `
      <article class="label-card">
        <div class="label-qr">${qrSvg}</div>
        <div class="label-title">${label.title}</div>
        <div class="label-subtitle">${label.subtitle || ""}</div>
        <div class="label-code">${label.code}</div>
      </article>
    `;
  }).join("");

  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (!printWindow) return;

  printWindow.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>
          body {
            margin: 0;
            font-family: "Segoe UI", sans-serif;
            color: #18314f;
            background: #ffffff;
          }
          .sheet {
            padding: 24px;
          }
          .sheet h1 {
            margin: 0 0 18px;
            font-size: 20px;
          }
          .labels {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 16px;
          }
          .label-card {
            border: 1px solid #d9e1ec;
            border-radius: 16px;
            padding: 16px;
            page-break-inside: avoid;
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            min-height: 220px;
          }
          .label-qr {
            margin-bottom: 10px;
          }
          .label-title {
            font-size: 18px;
            font-weight: 700;
            margin-bottom: 6px;
          }
          .label-subtitle {
            font-size: 13px;
            color: #6e7f96;
            margin-bottom: 8px;
          }
          .label-code {
            font-size: 11px;
            color: #6e7f96;
            word-break: break-all;
          }
          @media print {
            body {
              background: #ffffff;
            }
            .sheet {
              padding: 12mm;
            }
          }
        </style>
      </head>
      <body>
        <main class="sheet">
          <h1>${title}</h1>
          <section class="labels">${labelMarkup}</section>
        </main>
      </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => {
    printWindow.print();
  }, 250);
}
