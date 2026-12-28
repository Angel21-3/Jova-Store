import type { jsPDF } from "jspdf";
import {
  formatMoney,
  formatQuoteDate,
  formatQuoteNumber,
  getQuoteTotals,
  type Quote,
} from "./quotes";

type Color = [number, number, number];
type Align = "left" | "right" | "center";
type Column = { label: string; x: number; align: Align };

const PURPLE: Color = [75, 35, 119];
const LAVENDER: Color = [233, 223, 244];
const CREAM: Color = [244, 232, 214];
const INK: Color = [23, 19, 29];
const MUTED: Color = [105, 98, 113];
const LINE: Color = [221, 212, 230];

// A4 in millimetres.
const LEFT = 15;
const RIGHT = 195;
const BOTTOM = 280;

/** The PDF font has no emojis, which would come out as strange letters. */
function printable(text: string) {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/ ?[^\n\u0020-\u007e\u00a0-\u00ff]+/g, "")
    .trim();
}

async function loadLogo() {
  const response = await fetch("/jova-logo.png");
  if (!response.ok) throw new Error("No se pudo cargar el logo");
  return new Uint8Array(await response.arrayBuffer());
}

export async function createQuotePdf(quote: Quote): Promise<jsPDF> {
  // Loaded on demand: only the administrator needs it.
  const [{ jsPDF: Pdf }, logo] = await Promise.all([
    import("jspdf"),
    loadLogo(),
  ]);
  const doc = new Pdf({ unit: "mm", format: "a4", compress: true });
  const totals = getQuoteTotals(quote);
  let y = 0;

  function write(
    text: string | string[],
    x: number,
    lineY: number,
    {
      size = 10,
      bold = false,
      color = INK,
      align = "left",
    }: { size?: number; bold?: boolean; color?: Color; align?: Align } = {}
  ) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.text(text, x, lineY, { align });
  }

  function wrap(text: string, width: number, size: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.splitTextToSize(printable(text), width) as string[];
  }

  /** Starts another page when the next block does not fit. */
  function reserve(height: number) {
    if (y + height <= BOTTOM) return false;
    doc.addPage();
    y = 18;
    return true;
  }

  function tableHeader(columns: Column[]) {
    doc.setFillColor(...PURPLE);
    doc.roundedRect(LEFT, y, RIGHT - LEFT, 9, 1.5, 1.5, "F");
    for (const { label, x, align } of columns) {
      write(label, x, y + 6, {
        size: 9,
        bold: true,
        color: [255, 255, 255],
        align,
      });
    }
    y += 9;
  }

  function rowLine() {
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(LEFT, y, RIGHT, y);
  }

  // Header. The band has the background color of the logo.
  doc.setFillColor(...CREAM);
  doc.rect(0, 0, 210, 46, "F");
  doc.addImage(logo, "PNG", LEFT, 3, 40, 40);
  write("PROFORMA", RIGHT, 20, {
    size: 25,
    bold: true,
    color: PURPLE,
    align: "right",
  });
  write(formatQuoteNumber(quote.quote_number), RIGHT, 28, {
    size: 13,
    bold: true,
    align: "right",
  });
  write(`Fecha: ${formatQuoteDate(quote.quote_date)}`, RIGHT, 35, {
    color: MUTED,
    align: "right",
  });

  y = 57;
  write("CLIENTE", LEFT, y, { size: 8.5, bold: true, color: PURPLE });
  y += 6;
  const customer = wrap(quote.customer_name, RIGHT - LEFT, 14, true);
  write(customer, LEFT, y, { size: 14, bold: true });
  y += customer.length * 6;
  if (quote.customer_phone) {
    write(`Teléfono: ${printable(quote.customer_phone)}`, LEFT, y, {
      color: MUTED,
    });
    y += 5;
  }
  y += 5;

  const itemColumns: Column[] = [
    { label: "PRODUCTO", x: LEFT + 4, align: "left" },
    { label: "CANT.", x: 128, align: "center" },
    { label: "PRECIO", x: 161, align: "right" },
    { label: "TOTAL", x: RIGHT - 4, align: "right" },
  ];
  tableHeader(itemColumns);
  for (const item of quote.items) {
    const name = wrap(item.name, 98, 10.5, true);
    const description = item.description ? wrap(item.description, 98, 9) : [];
    const height = 6 + name.length * 4.6 + description.length * 4.1;
    if (reserve(height)) tableHeader(itemColumns);

    const firstLine = y + 6.6;
    write(name, LEFT + 4, firstLine, { size: 10.5, bold: true });
    if (description.length > 0) {
      write(description, LEFT + 4, firstLine + name.length * 4.6, {
        size: 9,
        color: MUTED,
      });
    }
    write(String(item.quantity), 128, firstLine, { align: "center" });
    write(formatMoney(item.price), 161, firstLine, { align: "right" });
    write(formatMoney(item.price * item.quantity), RIGHT - 4, firstLine, {
      bold: true,
      align: "right",
    });
    y += height;
    rowLine();
  }

  if (quote.payments.length > 0) {
    y += 10;
    reserve(24);
    write("ABONOS", LEFT, y, { size: 8.5, bold: true, color: PURPLE });
    y += 3;
    const paymentColumns: Column[] = [
      { label: "FECHA", x: LEFT + 4, align: "left" },
      { label: "DETALLE", x: 52, align: "left" },
      { label: "ABONO", x: RIGHT - 4, align: "right" },
    ];
    tableHeader(paymentColumns);
    for (const payment of quote.payments) {
      const detail = wrap(payment.detail || "Abono", 105, 10);
      const height = 5 + detail.length * 4.4;
      if (reserve(height)) tableHeader(paymentColumns);
      write(formatQuoteDate(payment.date), LEFT + 4, y + 6);
      write(detail, 52, y + 6);
      write(formatMoney(payment.amount), RIGHT - 4, y + 6, {
        bold: true,
        align: "right",
      });
      y += height;
      rowLine();
    }
  }

  // Totals, always together on one page.
  y += 9;
  reserve(46);
  const summary: [string, number][] = [
    ["Productos", totals.subtotal],
    ["Envío / entrega", quote.shipping_cost],
    ["Total", totals.total],
    ["Abonado", totals.paid],
  ];
  for (const [label, value] of summary) {
    const bold = label === "Total";
    write(label, 122, y, { size: bold ? 12 : 10, bold });
    write(formatMoney(value), RIGHT - 4, y, {
      size: bold ? 12 : 10,
      bold,
      align: "right",
    });
    y += 6.5;
  }
  doc.setFillColor(...LAVENDER);
  doc.roundedRect(117, y - 2, RIGHT - 117, 14, 2, 2, "F");
  write("SALDO PENDIENTE", 122, y + 6.8, {
    size: 10.5,
    bold: true,
    color: PURPLE,
  });
  write(formatMoney(totals.balance), RIGHT - 4, y + 7.2, {
    size: 15,
    bold: true,
    color: PURPLE,
    align: "right",
  });
  y += 22;

  if (quote.notes) {
    const notes = wrap(quote.notes, RIGHT - LEFT, 10);
    reserve(6 + notes.length * 4.6);
    write("NOTAS", LEFT, y, { size: 8.5, bold: true, color: PURPLE });
    write(notes, LEFT, y + 5.5);
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    write("Gracias por tu compra  ·  www.jovastoreec.com", LEFT, 289, {
      size: 9,
      color: MUTED,
    });
    write(`${page} de ${pages}`, RIGHT, 289, {
      size: 9,
      color: MUTED,
      align: "right",
    });
  }
  return doc;
}

export async function downloadQuotePdf(quote: Quote) {
  const doc = await createQuotePdf(quote);
  const customer = quote.customer_name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  await doc.save(
    `Proforma-${formatQuoteNumber(quote.quote_number)}-${customer}.pdf`,
    { returnPromise: true }
  );
}
