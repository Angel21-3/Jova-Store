import {
  formatMoney,
  formatQuoteNumber,
  getQuoteTotals,
  getToday,
  type Quote,
} from "./quotes";

const BLACK = "#111111";
const PURPLE = "#54258a";
const LAVENDER = "#e9ddf4";
const STRIPE = "#faf7fd";
const GREEN = "#13643f";
const WHITE = "#ffffff";
const MUTED = "#696271";
const LINE = "#cfc3db";

const WIDTH = 1200;
const LEFT = 40;
const RIGHT = WIDTH - LEFT;
// Orders on the left and payments on the right, as in the store's spreadsheet.
const ORDERS_RIGHT = 660;
const PAYMENTS_LEFT = 690;
const ROW = 46;
const RADIUS = 14;
// The drawing also has a separate hand on the right, which is left out.
const MASCOT = { src: "/jova-thumbs-up.webp", width: 560, height: 711 };
// Phones cannot create larger images.
const MAX_PIXELS = 16_000_000;

type TextStyle = {
  size?: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  italic?: boolean;
};

function formatLongDate(date: string, withYear: boolean) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("es-EC", {
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** Draws the quote and returns its height, which depends on its rows. */
function drawQuote(
  ctx: CanvasRenderingContext2D,
  quote: Quote,
  mascot: HTMLImageElement,
  fontFamily: string,
) {
  const totals = getQuoteTotals(quote);
  // The balance is the one of the day of the download, so the date is too.
  const today = getToday();

  function setFont({ size = 18, weight = 400, italic = false }: TextStyle) {
    ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${fontFamily}`;
  }

  /** Corners: top left, top right, bottom right and bottom left. */
  function box(
    x: number,
    y: number,
    width: number,
    height: number,
    color: string | CanvasGradient,
    corners: number | number[] = 0,
  ) {
    ctx.fillStyle = color;
    ctx.beginPath();
    // Old browsers only draw square corners.
    if (ctx.roundRect) ctx.roundRect(x, y, width, height, corners);
    else ctx.rect(x, y, width, height);
    ctx.fill();
  }

  function circle(x: number, y: number, radius: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function sparkle(x: number, y: number, size: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.quadraticCurveTo(x, y, x + size, y);
    ctx.quadraticCurveTo(x, y, x, y + size);
    ctx.quadraticCurveTo(x, y, x - size, y);
    ctx.quadraticCurveTo(x, y, x, y - size);
    ctx.fill();
  }

  function text(
    value: string,
    x: number,
    middle: number,
    style: TextStyle = {},
  ) {
    setFont(style);
    ctx.fillStyle = style.color ?? BLACK;
    ctx.textAlign = style.align ?? "left";
    ctx.textBaseline = "middle";
    ctx.fillText(value, x, middle);
  }

  function wrap(value: string, width: number, style: TextStyle) {
    setFont(style);
    const lines: string[] = [];
    for (const paragraph of value.split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/)) {
        let rest = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(rest).width > width) {
          lines.push(line);
          rest = word;
        }
        // A single word can also be wider than the column.
        while (rest.length > 1 && ctx.measureText(rest).width > width) {
          let end = rest.length - 1;
          while (end > 1 && ctx.measureText(rest.slice(0, end)).width > width) {
            end -= 1;
          }
          lines.push(rest.slice(0, end));
          rest = rest.slice(end);
        }
        line = rest;
      }
      lines.push(line);
    }
    return lines;
  }

  function label(
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    corners: number | number[] = [RADIUS, 0, 0, RADIUS],
  ) {
    box(x, y, width, height, PURPLE, corners);
    text(value, x + width / 2, y + height / 2, {
      size: 16,
      weight: 750,
      color: WHITE,
      align: "center",
    });
  }

  function heading(value: string, x: number, y: number, width: number) {
    box(x, y, width, 44, BLACK, [RADIUS, RADIUS, 0, 0]);
    text(value, x + 14, y + 23, { size: 22, weight: 800, color: WHITE });
  }

  function rowLine(x: number, y: number, right: number) {
    box(x, y - 1, right - x, 1, LINE);
  }

  // Header: the mascot stands on the band and rises above it.
  const bandTop = 92;
  const bandBottom = 292;
  const band = ctx.createLinearGradient(LEFT, bandTop, RIGHT, bandBottom);
  band.addColorStop(0, "#7a42bd");
  band.addColorStop(0.55, PURPLE);
  band.addColorStop(1, "#2c1050");
  box(LEFT, bandTop, RIGHT - LEFT, bandBottom - bandTop, band, 28);
  ctx.save();
  ctx.clip();
  circle(LEFT + 150, bandBottom - 60, 150, "rgba(255, 255, 255, 0.16)");
  circle(LEFT + 150, bandBottom - 60, 112, "rgba(255, 255, 255, 0.2)");
  circle(RIGHT - 60, bandTop - 10, 130, "rgba(255, 255, 255, 0.06)");
  circle(RIGHT - 250, bandBottom + 50, 110, "rgba(255, 255, 255, 0.05)");
  ctx.restore();
  const mascotHeight = bandBottom - 34;
  const mascotWidth = (mascotHeight * MASCOT.width) / MASCOT.height;
  ctx.drawImage(
    mascot,
    0,
    0,
    MASCOT.width,
    MASCOT.height,
    LEFT + 150 - mascotWidth / 2,
    bandBottom - mascotHeight,
    mascotWidth,
    mascotHeight,
  );
  sparkle(LEFT + 278, bandTop + 38, 15, "#ffd76a");
  sparkle(LEFT + 300, bandTop + 66, 8, WHITE);
  sparkle(LEFT + 30, bandTop + 50, 10, "#ffd76a");
  text("JOVA STORE", LEFT + 320, bandTop + 90, {
    size: 60,
    weight: 850,
    color: WHITE,
  });
  text(
    "Figuras de anime · Funkos · Coleccionables",
    LEFT + 322,
    bandTop + 140,
    {
      size: 19,
      color: LAVENDER,
    },
  );
  box(RIGHT - 236, bandTop + 48, 204, 104, WHITE, 20);
  text("PROFORMA", RIGHT - 134, bandTop + 78, {
    size: 16,
    weight: 800,
    color: PURPLE,
    align: "center",
  });
  text(formatQuoteNumber(quote.quote_number), RIGHT - 134, bandTop + 117, {
    size: 36,
    weight: 850,
    align: "center",
  });

  // Customer and date
  let y = bandBottom + 26;
  const customer = wrap(quote.customer_name, ORDERS_RIGHT - LEFT - 180, {
    size: 20,
    weight: 700,
  });
  const customerHeight = Math.max(50, customer.length * 26 + 20);
  label("CLIENTE", LEFT, y, 150, customerHeight);
  box(LEFT + 150, y, ORDERS_RIGHT - LEFT - 150, customerHeight, LAVENDER, [
    0,
    RADIUS,
    RADIUS,
    0,
  ]);
  customer.forEach((line, index) =>
    text(
      line,
      LEFT + 166,
      y + customerHeight / 2 + (index - (customer.length - 1) / 2) * 26,
      { size: 20, weight: 700 },
    ),
  );
  label("FECHA", PAYMENTS_LEFT, y, 130, customerHeight);
  box(
    PAYMENTS_LEFT + 130,
    y,
    RIGHT - PAYMENTS_LEFT - 130,
    customerHeight,
    LAVENDER,
    [0, RADIUS, RADIUS, 0],
  );
  text(
    formatLongDate(today, true),
    PAYMENTS_LEFT + 146,
    y + customerHeight / 2,
    { size: 19 },
  );
  y += customerHeight;
  if (quote.customer_phone) {
    y += 8;
    label("TELÉFONO", LEFT, y, 150, 44);
    box(LEFT + 150, y, ORDERS_RIGHT - LEFT - 150, 44, LAVENDER, [
      0,
      RADIUS,
      RADIUS,
      0,
    ]);
    text(quote.customer_phone, LEFT + 166, y + 22, { size: 19 });
    y += 44;
  }
  y += 28;

  // Orders
  const tablesTop = y;
  const quantityX = 402;
  const priceX = 536;
  const totalX = ORDERS_RIGHT - 14;
  heading("PEDIDOS", LEFT, y, ORDERS_RIGHT - LEFT);
  y += 44;
  box(LEFT, y, ORDERS_RIGHT - LEFT, 40, PURPLE);
  const header: TextStyle = { size: 15, weight: 750, color: WHITE };
  text("PRODUCTO / PEDIDO", LEFT + 14, y + 20, header);
  text("CANT.", quantityX, y + 20, { ...header, align: "center" });
  text("PRECIO", priceX, y + 20, { ...header, align: "right" });
  text("TOTAL", totalX, y + 20, { ...header, align: "right" });
  y += 40;
  for (const [index, item] of quote.items.entries()) {
    const name = wrap(item.name, 305, { size: 18, weight: 600 });
    const description = item.description
      ? wrap(item.description, 305, { size: 15 })
      : [];
    const height = Math.max(
      ROW,
      name.length * 23 +
        description.length * 20 +
        (item.delivered ? 22 : 0) +
        23,
    );
    if (index % 2) box(LEFT, y, ORDERS_RIGHT - LEFT, height, STRIPE);
    let lineY = y + 23;
    for (const line of name) {
      text(line, LEFT + 14, lineY, { weight: 600 });
      lineY += 23;
    }
    for (const line of description) {
      text(line, LEFT + 14, lineY - 1, { size: 15, color: MUTED });
      lineY += 20;
    }
    if (item.delivered) {
      text("✓ Entregado", LEFT + 14, lineY, {
        size: 15,
        weight: 750,
        color: GREEN,
      });
    }
    text(String(item.quantity), quantityX, y + 23, { align: "center" });
    text(formatMoney(item.price), priceX, y + 23, { align: "right" });
    text(formatMoney(item.price * item.quantity), totalX, y + 23, {
      weight: 600,
      align: "right",
    });
    y += height;
    rowLine(LEFT, y, ORDERS_RIGHT);
  }
  text("ENVÍO / ENTREGA", LEFT + 14, y + 23, { size: 17, weight: 750 });
  text(formatMoney(quote.shipping_cost), totalX, y + 23, { align: "right" });
  y += ROW;
  box(380, y, ORDERS_RIGHT - 380, 48, BLACK, RADIUS);
  text("TOTAL", 400, y + 25, { size: 18, weight: 800, color: WHITE });
  text(formatMoney(totals.total), totalX, y + 25, {
    size: 22,
    weight: 800,
    color: WHITE,
    align: "right",
  });
  const ordersBottom = y + 48;

  // Payments
  y = tablesTop;
  const detailX = PAYMENTS_LEFT + 176;
  const amountX = RIGHT - 14;
  heading("ABONOS", PAYMENTS_LEFT, y, RIGHT - PAYMENTS_LEFT);
  y += 44;
  box(PAYMENTS_LEFT, y, RIGHT - PAYMENTS_LEFT, 40, PURPLE);
  text("FECHA", PAYMENTS_LEFT + 14, y + 20, header);
  text("DETALLE", detailX, y + 20, header);
  text("ABONO", amountX, y + 20, { ...header, align: "right" });
  y += 40;
  if (quote.payments.length === 0) {
    text("Sin abonos todavía", PAYMENTS_LEFT + 14, y + 23, { color: MUTED });
    y += ROW;
    rowLine(PAYMENTS_LEFT, y, RIGHT);
  }
  for (const [paymentIndex, payment] of quote.payments.entries()) {
    const sameYear = payment.date.slice(0, 4) === today.slice(0, 4);
    const date = wrap(formatLongDate(payment.date, !sameYear), 156, {
      size: 17,
    });
    const detail = wrap(payment.detail || "Abono", 180, { size: 17 });
    const height = Math.max(
      ROW,
      Math.max(date.length, detail.length) * 22 + 24,
    );
    if (paymentIndex % 2) {
      box(PAYMENTS_LEFT, y, RIGHT - PAYMENTS_LEFT, height, STRIPE);
    }
    date.forEach((line, index) =>
      text(line, PAYMENTS_LEFT + 14, y + 23 + index * 22, { size: 17 }),
    );
    detail.forEach((line, index) =>
      text(line, detailX, y + 23 + index * 22, { size: 17 }),
    );
    text(formatMoney(payment.amount), amountX, y + 23, {
      weight: 600,
      align: "right",
    });
    y += height;
    rowLine(PAYMENTS_LEFT, y, RIGHT);
  }
  y += 10;
  box(PAYMENTS_LEFT + 160, y, RIGHT - PAYMENTS_LEFT - 160, 48, BLACK, RADIUS);
  text("ABONADO", detailX + 2, y + 25, { size: 18, weight: 800, color: WHITE });
  text(formatMoney(totals.paid), amountX, y + 25, {
    size: 22,
    weight: 800,
    color: WHITE,
    align: "right",
  });
  y = Math.max(ordersBottom, y + 48) + 32;

  // Summary
  const paid = totals.total > 0 && totals.balance === 0;
  heading("RESUMEN", LEFT, y, RIGHT - LEFT);
  y += 44;
  box(LEFT, y, 560, 92, LAVENDER, [0, 0, 0, RADIUS]);
  text("TOTAL PEDIDOS", LEFT + 32, y + 47, {
    size: 18,
    weight: 800,
    color: PURPLE,
  });
  text(formatMoney(totals.total), LEFT + 528, y + 47, {
    size: 34,
    weight: 850,
    align: "right",
  });
  box(LEFT + 560, y, RIGHT - LEFT - 560, 92, paid ? GREEN : PURPLE, [
    0,
    0,
    RADIUS,
    0,
  ]);
  text(paid ? "PAGADA" : "SALDO PENDIENTE", LEFT + 592, y + 47, {
    size: 18,
    weight: 800,
    color: WHITE,
  });
  text(formatMoney(totals.balance), RIGHT - 32, y + 47, {
    size: 44,
    weight: 850,
    color: WHITE,
    align: "right",
  });
  y += 92;

  if (quote.notes) {
    y += 26;
    text("NOTAS", LEFT, y + 10, { size: 15, weight: 800, color: PURPLE });
    y += 24;
    for (const line of wrap(quote.notes, RIGHT - LEFT, { size: 17 })) {
      text(line, LEFT, y + 14, { size: 17 });
      y += 25;
    }
  }

  y += 44;
  text("Gracias por tu compra ♡", WIDTH / 2, y, {
    size: 20,
    weight: 600,
    italic: true,
    color: PURPLE,
    align: "center",
  });
  text("www.jovastoreec.com", WIDTH / 2, y + 30, {
    size: 16,
    color: MUTED,
    align: "center",
  });
  return y + 66;
}

async function loadMascot() {
  const mascot = new Image();
  mascot.src = MASCOT.src;
  await mascot.decode();
  return mascot;
}

export async function createQuoteImage(quote: Quote) {
  const fontFamily = getComputedStyle(document.body).fontFamily;
  const [mascot] = await Promise.all([
    loadMascot(),
    // The canvas does not wait for the fonts of the page.
    document.fonts.load(`700 18px ${fontFamily}`),
  ]);

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede crear la imagen");

  // The first drawing only measures the height.
  const height = Math.ceil(drawQuote(ctx, quote, mascot, fontFamily));
  const scale = Math.min(2, Math.sqrt(MAX_PIXELS / (WIDTH * height)));
  canvas.width = Math.floor(WIDTH * scale);
  canvas.height = Math.floor(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, WIDTH, height);
  drawQuote(ctx, quote, mascot, fontFamily);

  const image = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!image) throw new Error("No se pudo crear la imagen");
  return image;
}

export async function downloadQuoteImage(quote: Quote) {
  const url = URL.createObjectURL(await createQuoteImage(quote));
  const customer = quote.customer_name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const link = document.createElement("a");
  link.href = url;
  link.download = `Proforma-${formatQuoteNumber(quote.quote_number)}-${customer}.png`;
  link.click();
  // Some phones read the file after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
