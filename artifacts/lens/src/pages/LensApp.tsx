import React, { useState, useEffect, useRef, useMemo } from "react";

const API_URL = "https://lens-api-qu0x.onrender.com/api/prices";
const API_BASE = API_URL.replace(/\/api\/prices$/, "");

// ─── Catálogo completo ──ui───────lens───────────────────────────────────────────────
const CATALOG: Record<string, any[]> = {
  Currencies: [
    { id: "MXN", label: "MXN", flag: "🇲🇽", name: "Mexican Peso" },
    { id: "USD", label: "USD", flag: "🇺🇸", name: "Dollar" },
    { id: "EUR", label: "EUR", flag: "🇪🇺", name: "Euro" },
    { id: "GBP", label: "GBP", flag: "🇬🇧", name: "Pound Sterling" },
    { id: "JPY", label: "JPY", flag: "🇯🇵", name: "Yen" },
    { id: "CAD", label: "CAD", flag: "🇨🇦", name: "Canadian Dollar" },
    { id: "BRL", label: "BRL", flag: "🇧🇷", name: "Real" },
    { id: "CHF", label: "CHF", flag: "🇨🇭", name: "Swiss Franc" },
    { id: "CNY", label: "CNY", flag: "🇨🇳", name: "Yuan" },
    { id: "ARS", label: "ARS", flag: "🇦🇷", name: "Argentine Peso (oficial)" },
  ],
  Crypto: [
    { id: "BTC", label: "BTC", symbol: "₿", name: "Bitcoin", color: "#F7931A" },
    {
      id: "ETH",
      label: "ETH",
      symbol: "Ξ",
      name: "Ethereum",
      color: "#627EEA",
    },
    { id: "SOL", label: "SOL", symbol: "◎", name: "Solana", color: "#9945FF" },
    { id: "XRP", label: "XRP", symbol: "✕", name: "XRP", color: "#346AA9" },
    { id: "ADA", label: "ADA", symbol: "₳", name: "Cardano", color: "#0D99FF" },
    {
      id: "DOGE",
      label: "DOGE",
      symbol: "Ð",
      name: "Dogecoin",
      color: "#C2A633",
    },
    {
      id: "AVAX",
      label: "AVAX",
      symbol: "▲",
      name: "Avalanche",
      color: "#E84142",
    },
    {
      id: "DOT",
      label: "DOT",
      symbol: "●",
      name: "Polkadot",
      color: "#E6007A",
    },
  ],
  Commodities: [
    { id: "XAU", label: "XAU", symbol: "◈", name: "Gold (futures)", color: "#C9A84C" },
    { id: "XAG", label: "XAG", symbol: "◇", name: "Silver (futures)", color: "#A8A9AD" },
    {
      id: "WTI",
      label: "WTI",
      symbol: "⬡",
      name: "Oil WTI (futures)",
      color: "#6B4F2A",
    },
    { id: "CU", label: "CU", symbol: "⬟", name: "Copper (futures)", color: "#B87333" },
  ],
};

const ALL_ASSETS: any[] = Object.values(CATALOG).flat();
const DEFAULT_FAVORITES = ["MXN", "USD", "BTC", "XAU"];

function getAsset(id: string): any {
  return ALL_ASSETS.find((a) => a.id === id) ?? { id, label: id, name: id };
}

// ─── TENSION real ───────────────────────────────────────────────────────────
// Las dos curvas de TENSION se dibujan con el HISTORIAL REAL del ratio
// (las mismas velas diarias 1A que la hoja y los indicadores), nunca con
// Math.random ni con una tabla fija de volatilidad.
//  - Asset Value Relation: logaritmo del ratio referencia/comparación,
//    centrado en su media geométrica del año y con ESCALA FIJA para
//    todos los pares (K = 0,05 por unidad log, sin dividir por el
//    rango del año). K se midió contra el desplegado: reproduce sus
//    bandas (BTC ~5 px, MXN ~2 px), así la gráfica se ve como
//    ahorita, pero con forma real. La escala vertical es de diseño,
//    como antes.
//  - Relative Tension: SIEMPRE una de las tres formas canónicas de Luis
//    (plano = LOW, S = MEDIUM, U = HIGH), exactamente como en lo
//    desplegado: mismos colores, grosores, amplitudes y frecuencias.
//    Lo que cambia con el mercado es EL NIVEL, no la forma: el nivel
//    se calcula con datos reales (desviación estándar rodante de 30
//    días de los retornos log diarios del ratio, últimos 30 días).
//    Nivel: HIGH ≥ 4 %, MEDIUM ≥ 1,5 %, si no LOW. Estos umbrales
//    son un criterio definido para Lens, no una norma publicada.
//  Sin historial real (commodities, ARS): las curvas quedan planas en
//  el bias, sin movimiento inventado.
const TENSION_HIGH = 0.04;
const TENSION_MEDIUM = 0.015;

// Cierres diarios del ratio con el precio en vivo al final: si la última
// vela es de hoy, su cierre YA es el precio en vivo (techLive lo actualiza);
// si es de días atrás (divisa en fin de semana), se añade el precio en
// vivo real como punto de hoy. Sin velas no se inventa serie.
function tensionCloses(
  candles: Candle[],
  livePrice: number | null,
): number[] {
  const closes = candles
    .map((c) => c.c)
    .filter((v) => typeof v === "number" && v > 0 && Number.isFinite(v));
  if (livePrice === null || !(livePrice > 0) || !Number.isFinite(livePrice))
    return closes;
  if (candles.length === 0) return closes;
  const lastT = candles[candles.length - 1].t;
  if (dateStr(new Date(lastT)) !== dateStr(new Date())) closes.push(livePrice);
  return closes;
}

// Desviación estándar muestral rodante (ventana en días) de los
// retornos log diarios. Un valor por cada día con `window` retornos
// previos.
function rollingStd(closes: number[], window: number): number[] {
  if (closes.length < window + 1) return [];
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++)
    rets.push(Math.log(closes[i] / closes[i - 1]));
  const out: number[] = [];
  for (let i = window - 1; i < rets.length; i++) {
    const w = rets.slice(i - window + 1, i + 1);
    const m = w.reduce((a, b) => a + b, 0) / w.length;
    const v =
      w.reduce((a, b) => a + (b - m) * (b - m), 0) / (w.length - 1);
    out.push(Math.sqrt(v));
  }
  return out;
}

// ─── Transición tipo liga al cambiar de par ─────────────────────────────────
// Una sola curva se transforma de la forma anterior a la verdadera del
// par nuevo en 600 ms, con el easing exacto del Preview aprobado:
// easeOutBack s=0.9 (~70 % a los 150 ms, 98,8 % a los 300 ms,
// sobrepasa ~+3 % hacia los 410 ms y asienta exacto en 1). Nada se
// enciman: no hay fundido de dos escenas, solo interpolación de la
// misma curva, y el estado final es exactamente el objetivo verdadero.
// UNA sola liga por cambio: el objetivo es siempre el verdadero del
// par nuevo (arriba los biases, que se conocen al instante; abajo el
// nivel real, que espera a que su historial esté listo sin caer a
// LOW ni usar el del par anterior). Con la precarga de favoritos el
// objetivo ya existe al tocar y la transformación es directa, como
// en el Preview.
const LIGA_MS = 600;
function ligaEase(t: number): number {
  const u = t - 1;
  return 1 + 1.9 * u * u * u + 0.9 * u * u;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function tensionLevel(std: number | null): "LOW" | "MEDIUM" | "HIGH" {
  if (std === null) return "LOW";
  if (std >= TENSION_HIGH) return "HIGH";
  if (std >= TENSION_MEDIUM) return "MEDIUM";
  return "LOW";
}

// Puntos de Asset Value Relation: el log del ratio, centrado en la media
// geométrica de los extremos del año y con ESCALA FIJA para todos los
// pares (K = 0,05 por unidad log, sin dividir por el rango del año):
// un +6 % se dibuja chico y un +42 % se dibuja grande, cada par con su
// volatilidad real. La línea de arriba sube cuando la referencia gana
// frente a la comparación; la de abajo es su espejo. Muestreado a 120
// puntos, como antes. Sin historial o sin recorrido: plano en el bias.
function buildTensionPoints(
  candles: Candle[],
  livePrice: number | null,
  topBias: number,
  botBias: number,
): { top: number[]; bot: number[] } {
  const flat = {
    top: new Array(120).fill(topBias),
    bot: new Array(120).fill(botBias),
  };
  const closes = tensionCloses(candles, livePrice);
  if (closes.length < 2) return flat;
  const logs = closes.map((c) => Math.log(c));
  const lo = Math.min(...logs);
  const hi = Math.max(...logs);
  const range = hi - lo;
  if (!(range > 1e-12)) return flat;
  // Centro: media geométrica de los extremos del año (punto de
  // referencia del ratio, no se dibuja). La escala es FIJA (K = 0,05):
  // NO se divide por el rango del año, para que la magnitud visual
  // sea comparable entre pares. K se midió contra el desplegado para
  // que la gráfica se vea como ahorita: BTC ~5 px de banda, MXN
  // ~2 px, la azul sin cruzar el centro.
  const center = (hi + lo) / 2;
  const K = 0.05;
  const dev = logs.map((l) => l - center);
  const n = 120;
  const top: number[] = [];
  const bot: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = Math.min(
      dev.length - 1,
      Math.floor((i / (n - 1)) * (dev.length - 1)),
    );
    top.push(topBias + K * dev[idx]);
    bot.push(botBias - K * dev[idx]);
  }
  return { top, bot };
}

// ─── Rates iniciales (sin dato) ─────────────────────────────────────────────
// Sin precio hasta el primer fetch exitoso: NaN = sin dato, la UI
// muestra "—". Nunca un valor fijo viejo: un precio de respaldo
// desactualizado convertiría mal con un error grande.
const INITIAL_RATES: Record<string, number> = {
  USD: 1,
  MXN: NaN,
  EUR: NaN,
  GBP: NaN,
  JPY: NaN,
  CAD: NaN,
  BRL: NaN,
  CHF: NaN,
  CNY: NaN,
  ARS: NaN,
  BTC: NaN,
  ETH: NaN,
  SOL: NaN,
  XRP: NaN,
  ADA: NaN,
  DOGE: NaN,
  AVAX: NaN,
  DOT: NaN,
  XAU: NaN,
  XAG: NaN,
  WTI: NaN,
  CU: NaN,
};

// ─── buildRates — lee el JSON del API y construye rates normalizados a USD ────
// Forex (MXN, EUR, GBP...): usdRate = unidades por dólar → para convertir: amount / rate
// Crypto (BTC, ETH...) y commodities (XAU, XAG, WTI, CU): usd = dólares
// por unidad → rate = precio directo (la API ya los da en USD).
// Fallback: NaN = la API no trajo ese precio. Nunca un valor fijo viejo:
// la UI muestra "—" en vez de convertir con un precio desactualizado.
function buildRates(data: any): Record<string, number> {
  const fx = data?.exchangeRates ?? {};
  const px = data?.prices ?? {};

  // helper para leer forex con fallback. Solo se acepta un número
  // finito: si la API trae null, texto u otro tipo (por ejemplo tras
  // un cambio de versión), se trata como dato faltante → NaN → "—",
  // nunca se convierte con un valor inválido. Un campo extra que la
  // API agregue en el futuro simplemente se ignora: aquí solo se
  // leen las claves conocidas.
  const fxRate = (id: string, fallback: number) => {
    const v = fx[id]?.usdRate;
    return typeof v === "number" && Number.isFinite(v) && v > 0
      ? v
      : fallback;
  };

  // helper para leer crypto con fallback (mismo criterio que fxRate)
  const pxRate = (id: string, fallback: number) => {
    const v = px[id]?.usd;
    return typeof v === "number" && Number.isFinite(v) && v > 0
      ? v
      : fallback;
  };

  return {
    USD: 1,
    // Forex — unidades por dólar
    MXN: fxRate("MXN", NaN),
    EUR: fxRate("EUR", NaN),
    GBP: fxRate("GBP", NaN),
    JPY: fxRate("JPY", NaN),
    CAD: fxRate("CAD", NaN),
    BRL: fxRate("BRL", NaN),
    CHF: fxRate("CHF", NaN),
    CNY: fxRate("CNY", NaN),
    ARS: fxRate("ARS", NaN),
    // Crypto — dólares por unidad
    BTC: pxRate("BTC", NaN),
    ETH: pxRate("ETH", NaN),
    SOL: pxRate("SOL", NaN),
    XRP: pxRate("XRP", NaN),
    ADA: pxRate("ADA", NaN),
    DOGE: pxRate("DOGE", NaN),
    AVAX: pxRate("AVAX", NaN),
    DOT: pxRate("DOT", NaN),
    // Commodities — dólares por unidad. NaN = la API no trajo precio
    // (Yahoo falló y no hay caché): la UI muestra "—", nunca un fijo.
    XAU: pxRate("XAU", NaN),
    XAG: pxRate("XAG", NaN),
    WTI: pxRate("WTI", NaN),
    CU: pxRate("CU", NaN),
  };
}

// ─── Tipos de activo ──────────────────────────────────────────────────────────
// "forex"  → rate = unidades por USD  (MXN, EUR, GBP, JPY, CAD, BRL, CHF, CNY, ARS)
// "crypto" → rate = USD por unidad    (BTC, ETH, SOL, XRP, ADA, DOGE, AVAX, DOT, XAU, XAG, WTI, CU)
const FOREX_IDS = new Set([
  "MXN",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "BRL",
  "CHF",
  "CNY",
  "ARS",
]);

function toUSD(
  amount: number,
  id: string,
  rates: Record<string, number>,
): number {
  if (id === "USD") return amount;
  if (FOREX_IDS.has(id)) return amount / rates[id]; // ej: 100 MXN / tipo MXN por USD
  return amount * rates[id]; // ej: 1 BTC * precio BTC en USD
}

function fromUSD(
  usd: number,
  id: string,
  rates: Record<string, number>,
): number {
  if (id === "USD") return usd;
  if (FOREX_IDS.has(id)) return usd * rates[id]; // ej: USD * tipo MXN por USD = MXN
  return usd / rates[id]; // ej: USD / precio BTC en USD = BTC
}

function convert(
  amount: number,
  from: string,
  to: string,
  rates: Record<string, number>,
): number {
  if (from === to) return amount;
  const usd = toUSD(amount, from, rates);
  return fromUSD(usd, to, rates);
}

// ─── Formateo por activo ──────────────────────────────────────────────────────
// Decimales para fiat según el monto, igual que fmtPhoto: con montos
// chicos (< 1) 2 decimales redondean el precio unitario (1 DOGE =
// $0,0486 se veía "$ 0.05", +2,9%). >= 1 → 2 decimales, igual que
// siempre; 0,01–0,99 → 4; < 0,01 → hasta 8, 2 cifras significativas.
// La misma regla manda al teclear una cantidad fiat (ver
// amountDecimals): lo que se puede escribir es lo que fmt muestra.
function fiatDecimals(x: number): number {
  const a = Math.abs(x);
  return a >= 1
    ? 2
    : a >= 0.01
      ? 4
      : a > 0
        ? Math.min(8, Math.max(6, 2 - Math.floor(Math.log10(a)) - 1))
        : 6;
}

function fmt(v: number, id: string): string {
  if (id === "BTC") return "₿ " + v.toFixed(6);
  if (id === "ETH") return "Ξ " + v.toFixed(4);
  if (id === "SOL") return "◎ " + v.toFixed(4);
  if (id === "XRP") return "✕ " + v.toFixed(4);
  if (id === "ADA") return "₳ " + v.toFixed(4);
  if (id === "DOGE") return "Ð " + v.toFixed(4);
  if (id === "AVAX") return "▲ " + v.toFixed(4);
  if (id === "DOT") return "● " + v.toFixed(4);
  if (id === "XAU") return "◈ " + v.toFixed(4) + " oz";
  if (id === "XAG") return "◇ " + v.toFixed(3) + " oz";
  if (id === "WTI") return "⬡ " + v.toFixed(2) + " bbl";
  if (id === "CU") return "⬟ " + v.toFixed(3) + " lb";
  if (id === "USD")
    return (
      "$ " +
      v.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: fiatDecimals(v),
      })
    );
  if (id === "EUR")
    return (
      "€ " +
      v.toLocaleString("de-DE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: fiatDecimals(v),
      })
    );
  if (id === "GBP")
    return (
      "£ " +
      v.toLocaleString("en-GB", {
        minimumFractionDigits: 2,
        maximumFractionDigits: fiatDecimals(v),
      })
    );
  if (id === "JPY") return "¥ " + Math.round(v).toLocaleString("ja-JP");
  if (id === "ARS")
    return (
      "$ " +
      v.toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: fiatDecimals(v),
      })
    );
  // resto de forex
  return v.toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: fiatDecimals(v),
  });
}

// ─── Cantidades editables en MAIN (ambas) ─────────────────────────────────────
// La cantidad que manda es la seleccionada (la que se teclea); la otra
// es el resultado con la MISMA conversión de siempre (convert), en el
// sentido que toque. Nada de precios nuevos: tocar la inferior la
// selecciona con el valor que ya mostraba (sin símbolo ni unidad) y
// la superior se recalcula en vivo, y viceversa.

// Decimales que admite cada activo al teclear: los mismos que fmt
// muestra para ese activo y ese monto (BTC 6, ETH/SOL/XRP/ADA/DOGE/
// AVAX/DOT 4, XAU 4, XAG 3, WTI 2, CU 3, JPY 0; fiat según magnitud:
// >= 1 → 2, chico → 4 a 8, igual que el resultado que se ve). Con
// monto 0 en fiat se dejan teclear los ceros decimales (0.000…)
// hasta 8, para poder llegar a cantidades chicas sin que el punto
// se coma los ceros en el camino.
function amountDecimals(id: string, v: number): number {
  if (id === "BTC") return 6;
  if (
    id === "ETH" ||
    id === "SOL" ||
    id === "XRP" ||
    id === "ADA" ||
    id === "DOGE" ||
    id === "AVAX" ||
    id === "DOT" ||
    id === "XAU"
  )
    return 4;
  if (id === "XAG" || id === "CU") return 3;
  if (id === "WTI") return 2;
  if (id === "JPY") return 0;
  return v === 0 ? 8 : fiatDecimals(v);
}

// Texto canónico de la cantidad tecleada: dígitos con un solo punto
// decimal opcional, sin comas de miles (esas son solo de pantalla).
// Se conserva tal cual lo tecleado: el punto suelto ("0.") y los
// ceros decimales ("1.50") no se pierden al reformatear, como sí
// pasaba con el toLocaleString de antes. Los decimales nuevos se
// topan a los del activo; una cantidad que ya traía más decimales
// (p. ej. quedó del otro lado tras un swap o un cambio de activo)
// no se redondea en silencio: se conserva y solo no admite más.
function normalizeTypedAmount(
  rawInput: string,
  id: string,
  existing: string,
): string {
  const s = rawInput.replace(/[^0-9.]/g, "");
  if (!s) return "";
  const dot = s.indexOf(".");
  let intPart = dot === -1 ? s : s.slice(0, dot);
  const decPart = dot === -1 ? null : s.slice(dot + 1).replace(/\./g, "");
  // Tope de dígitos enteros: sin él, teclear cientos de dígitos
  // desborda a Infinity y la conversión mostraría un infinito.
  intPart = intPart.replace(/^0+(?=\d)/, "").slice(0, 15);
  if (intPart === "") intPart = "0";
  if (decPart === null) return intPart;
  const value = parseFloat(`${intPart}.${decPart || "0"}`);
  const existingDecimals = existing.includes(".")
    ? existing.length - existing.indexOf(".") - 1
    : 0;
  const cap = Math.max(amountDecimals(id, value), existingDecimals);
  // Activo sin decimales (JPY): el punto ni se queda colgando.
  if (cap === 0) return intPart;
  return `${intPart}.${decPart.slice(0, cap)}`;
}

// Pantalla de la cantidad tecleada: miles con coma, como siempre, y
// la parte decimal exactamente como se tecleó (punto y ceros).
function formatTypedAmount(canonical: string): string {
  if (!canonical) return "";
  const dot = canonical.indexOf(".");
  const intPart = dot === -1 ? canonical : canonical.slice(0, dot);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dot === -1 ? grouped : `${grouped}.${canonical.slice(dot + 1)}`;
}

// Valor con el que arranca la cantidad al seleccionarla: el resultado
// que ya se veía, sin símbolo ni unidad y con los decimales que fmt
// mostraba (en fiat se recortan los ceros que fmt tampoco enseñaba,
// dejando mínimo 2). Así la ida y vuelta coincide dentro del
// redondeo que ya estaba en pantalla, sin inventar precisión.
function seedAmountString(v: number, id: string): string {
  const cap = amountDecimals(id, v);
  let s = v.toLocaleString("en-US", {
    useGrouping: false,
    minimumFractionDigits: cap,
    maximumFractionDigits: cap,
  });
  if (cap > 2 && id !== "BTC" && !CRYPTO_IDS.has(id) && !COMMODITY_IDS.has(id)) {
    // Fiat chico: fmt enseña máximo fiatDecimals pero recorta ceros
    // finales hasta dejar 2; la semilla se ve igual que el resultado.
    while (s.includes(".") && s.length - s.indexOf(".") - 1 > 2 && s.endsWith("0"))
      s = s.slice(0, -1);
  }
  return s;
}

// ─── Velas (historial) ────────────────────────────────────────────────────────
// Una sola gráfica de velas del activo de comparación. Por dentro la base es
// el dólar (como en FOMO): las velas se traen en USD y se muestran en la
// referencia elegida. Fuentes reales públicas, sin key, sin datos inventados:
//  - crypto: velas Coinbase Exchange (OHLC real)
//  - divisas: OHLC diario real de Yahoo Finance (chart API, sin key:
//    USDMXN=X, EURUSD=X, ...); si Yahoo falla, cierres diarios
//    Frankfurter (base USD) como fallback. La vela diaria de divisas
//    ya tiene mecha real (high/low del día), no mecha = cuerpo.
//  - commodities: futuros Yahoo vía /api/commodity-history
//    (GC=F, SI=F, CL=F, HG=F). Nunca se usa Math.random para las velas.
type Candle = {
  t: number;
  // Fecha de la primera vela del grupo cuando la barra es un agregado
  // de varios días (solo en `displayed`); sin agrupar, no viene.
  t0?: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
};
type CandleRange = "1D" | "1S" | "1M" | "3M" | "YTD" | "1A" | "5A" | "All";
type CandleStatus = "loading" | "ok" | "empty" | "error";

const CRYPTO_IDS = new Set([
  "BTC",
  "ETH",
  "SOL",
  "XRP",
  "ADA",
  "DOGE",
  "AVAX",
  "DOT",
]);
const COMMODITY_IDS = new Set(["XAU", "XAG", "WTI", "CU"]);
function usdPerUnitNow(id: string, rates: Record<string, number>): number {
  if (id === "USD") return 1;
  if (FOREX_IDS.has(id)) return 1 / (rates[id] ?? 1);
  return rates[id] ?? 1;
}

// Ningún fetch de velas puede quedarse colgado: sin timeout, un
// Frankfurter atascado (522/timeout, visto en vivo) dejaba la hoja en
// "loading history…" 30-45 s. Con 15 s el fallo es rápido y la hoja
// muestra error + retry, nunca un colgado.
async function fetchTimeout(url: string, ms = 15000): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(ms) });
}

function dateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Serie diaria de cierres en USD entre dos fechas: [{ fecha, usd por 1 unidad }].
// null = sin fuente real gratuita sin key.
// Crypto: Coinbase solo devuelve 300 velas por llamada → se piden en bloques
// de 300 días. Divisas: Frankfurter acepta el rango completo en una llamada
// (es el fallback cuando Yahoo falla; ver fetchYahooFxOHLC).
async function fetchUsdDailyClosesRange(
  id: string,
  start: Date,
  end: Date,
): Promise<{ date: string; t: number; usd: number }[] | null> {
  if (id === "USD") {
    const out = [];
    for (
      let d = new Date(start);
      d <= end;
      d = new Date(d.getTime() + 86400000)
    ) {
      out.push({ date: dateStr(d), t: d.getTime(), usd: 1 });
    }
    return out;
  }
  if (CRYPTO_IDS.has(id)) {
    // Los chunks se piden EN PARALELO, no uno tras otro: con 13 chunks
    // secuenciales la hoja tardaba 30-45 s en el teléfono (cada chunk
    // ~2 s de ida y vuelta); en paralelo cuesta lo que el chunk más
    // lento (~1 s en total). El orden se restaura con el sort final.
    const ranges: { s: Date; e: Date }[] = [];
    let chunkStart = new Date(start);
    while (chunkStart <= end) {
      const chunkEnd = new Date(
        Math.min(end.getTime(), chunkStart.getTime() + 299 * 86400000),
      );
      ranges.push({ s: chunkStart, e: chunkEnd });
      chunkStart = new Date(chunkEnd.getTime() + 86400000);
    }
    const parts = await Promise.all(
      ranges.map(async ({ s, e }) => {
        const r = await fetchTimeout(
          `https://api.exchange.coinbase.com/products/${id}-USD/candles?granularity=86400&start=${s.toISOString()}&end=${e.toISOString()}`,
        );
        if (!r.ok) throw new Error("coinbase");
        const rows: any[] = await r.json();
        return rows.map((row) => ({
          date: dateStr(new Date(row[0] * 1000)),
          t: row[0] * 1000,
          usd: row[4],
        }));
      }),
    );
    return parts.flat().sort((a, b) => a.t - b.t);
  }
  if (FOREX_IDS.has(id)) {
    const r = await fetchTimeout(
      `https://api.frankfurter.dev/v1/${dateStr(start)}..${dateStr(end)}?base=USD&symbols=${id}`,
    );
    if (!r.ok) throw new Error("frankfurter");
    const data: any = await r.json();
    return Object.keys(data.rates ?? {})
      .sort()
      .map((date) => ({
        date,
        t: new Date(date + "T00:00:00Z").getTime(),
        usd: 1 / data.rates[date][id],
      }));
  }
  return null; // commodities: sin fuente real gratuita sin key
}

// Últimos `days` días de cierres diarios.
async function fetchUsdDailyCloses(id: string, days: number) {
  const end = new Date();
  const start = new Date(end.getTime() - (days + 2) * 86400000);
  return fetchUsdDailyClosesRange(id, start, end);
}

// ─── Yahoo Finance: OHLC diario real de divisas ─────────────────────────────
// Yahoo da OHLC REAL (open/high/low/close del día) para forex, así que las
// velas de divisas por fin tienen mecha real: antes solo había cierres y la
// mecha era el cuerpo por construcción.
// Símbolo Yahoo → USD por 1 unidad:
//  - USDMXN=X, USDJPY=X, USDCAD=X, USDBRL=X, USDCHF=X, USDCNY=X, USDARS=X:
//    cotizan unidades de la divisa por 1 USD → usd por unidad = 1/precio.
//  - EURUSD=X, GBPUSD=X: cotizan USD por 1 unidad → directo.
// CUIDADO CORS: query1/query2.finance.yahoo.com NO devuelven
// Access-Control-Allow-Origin (verificado con curl enviando Origin: el
// header no aparece ni en GET ni en el preflight OPTIONS), así que un
// fetch directo desde el navegador PUEDE fallar por CORS. Por eso el
// orden de fuentes es: /api/fx-history de la API de Lens (Yahoo
// server-side, sin CORS) → Yahoo directo → Frankfurter. Si todo falla,
// null y el llamador cae a Frankfurter; nunca datos inventados y nunca
// una hoja rota.
const YAHOO_FX_SYMBOL: Record<string, { symbol: string; invert: boolean }> = {
  MXN: { symbol: "USDMXN=X", invert: true },
  EUR: { symbol: "EURUSD=X", invert: false },
  GBP: { symbol: "GBPUSD=X", invert: false },
  JPY: { symbol: "USDJPY=X", invert: true },
  CAD: { symbol: "USDCAD=X", invert: true },
  BRL: { symbol: "USDBRL=X", invert: true },
  CHF: { symbol: "USDCHF=X", invert: true },
  CNY: { symbol: "USDCNY=X", invert: true },
  ARS: { symbol: "USDARS=X", invert: true },
};

// OHLC diario en USD por 1 unidad, o null si no hay serie real (sin
// símbolo, Yahoo caído, CORS, datos vacíos). Nunca tira excepción: el
// llamador cae al fallback de Frankfurter. Saneado igual que Coinbase:
// se tira la vela si algún OHLC es <= 0 o nulo, y un extremo absurdo
// (high a más del doble del cuerpo, low a menos de la mitad) se recorta
// al cuerpo, para que un solo dato malo no reviente la escala.
//
// ORDEN DE FUENTES: primero /api/fx-history de la API de Lens, que jala
// Yahoo del lado del servidor (sin CORS, ~1 s); si falla, Yahoo directo
// (puede bloquearse por CORS); si eso también falla, null y el llamador
// cae a Frankfurter. Nunca datos inventados.
// Construye velas en USD por unidad a partir de una serie Yahoo cruda
// (timestamps en segundos + open/high/low/close). La inversión 1/x se
// hace campo por campo: el máximo invertido es el espejo del mínimo
// original (igual que invertCandles).
function yahooFxSeriesToCandles(
  ts: number[],
  q: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[] },
  invert: boolean,
): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    let o = q.open?.[i];
    let h = q.high?.[i];
    let l = q.low?.[i];
    let c = q.close?.[i];
    if (!(o != null && h != null && l != null && c != null && o > 0 && h > 0 && l > 0 && c > 0)) continue;
    if (invert) {
      const oi = o;
      const hi = h;
      const li = l;
      const ci = c;
      o = 1 / oi;
      h = 1 / li;
      l = 1 / hi;
      c = 1 / ci;
    }
    const lo = Math.min(o, c);
    const hi = Math.max(o, c);
    // Una vela real cumple siempre h >= max(o,c) y l <= min(o,c): Yahoo
    // a veces trae un tick malo (high por debajo del close por una
    // fracción) y el recorte de arriba no lo corrige; el ratio lo hereda
    // y el tooltip muestra H < C. Se normaliza al cuerpo, no se inventa nada.
    const hh = Math.max(h > 2 * hi ? hi : h, o, c);
    const ll = Math.min(l < 0.5 * lo ? lo : l, o, c);
    out.push({
      t: ts[i] * 1000,
      o,
      h: hh,
      l: ll,
      c,
    });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

async function fetchYahooFxOHLC(
  id: string,
  days: number,
): Promise<Candle[] | null> {
  const y = YAHOO_FX_SYMBOL[id];
  if (!y) return null;
  // 1. API de Lens: /api/fx-history (Yahoo server-side, sin CORS).
  try {
    const r = await fetchTimeout(
      `${API_BASE}/api/fx-history?symbol=${encodeURIComponent(y.symbol)}&days=${days}`,
    );
    if (r.ok) {
      const d: any = await r.json();
      const candles = yahooFxSeriesToCandles(
        d?.timestamps ?? [],
        { open: d?.open, high: d?.high, low: d?.low, close: d?.close },
        y.invert,
      );
      if (candles.length > 0) return candles;
    }
  } catch {
    // Cae a Yahoo directo.
  }
  // 2. Yahoo directo (puede fallar por CORS en el navegador).
  try {
    const end = new Date();
    const start = new Date(end.getTime() - (days + 2) * 86400000);
    const r = await fetchTimeout(
      `https://query1.finance.yahoo.com/v8/finance/chart/${y.symbol}?period1=${Math.floor(start.getTime() / 1000)}&period2=${Math.floor(end.getTime() / 1000)}&interval=1d`,
    );
    if (!r.ok) return null;
    const d: any = await r.json();
    const res = d?.chart?.result?.[0];
    if (!res) return null;
    const candles = yahooFxSeriesToCandles(
      res.timestamp ?? [],
      res.indicators?.quote?.[0] ?? {},
      y.invert,
    );
    return candles.length > 0 ? candles : null;
  } catch {
    return null;
  }
}

// ─── Yahoo Finance: OHLC diario real de commodities ─────────────────────────
// Igual que las divisas, pero oro/plata/petróleo/cobre cotizan en USD por
// unidad (GC=F etc.), así que no hay inversión: el precio Yahoo ES el
// precio en USD. Mismo orden de fuentes: /api/commodity-history de la API
// de Lens (Yahoo server-side, sin CORS) → Yahoo directo (puede bloquearse
// por CORS) → null. Sin esta serie, la hoja dividía la historia de la
// otra pierna entre el precio en vivo y el commodity quedaba plano en
// toda la historia: nunca más ese camino (ver fetchCandles).
const YAHOO_COMMODITY_SYMBOL: Record<string, string> = {
  XAU: "GC=F",
  XAG: "SI=F",
  WTI: "CL=F",
  CU: "HG=F",
};

async function fetchYahooCommodityOHLC(
  id: string,
  days: number,
): Promise<Candle[] | null> {
  const symbol = YAHOO_COMMODITY_SYMBOL[id];
  if (!symbol) return null;
  // 1. API de Lens: /api/commodity-history (Yahoo server-side, sin CORS).
  try {
    const r = await fetchTimeout(
      `${API_BASE}/api/commodity-history?symbol=${encodeURIComponent(symbol)}&days=${days}`,
    );
    if (r.ok) {
      const d: any = await r.json();
      const candles = yahooFxSeriesToCandles(
        d?.timestamps ?? [],
        { open: d?.open, high: d?.high, low: d?.low, close: d?.close },
        false,
      );
      if (candles.length > 0) return candles;
    }
  } catch {
    // Cae a Yahoo directo.
  }
  // 2. Yahoo directo (puede fallar por CORS en el navegador).
  try {
    const end = new Date();
    const start = new Date(end.getTime() - (days + 2) * 86400000);
    const r = await fetchTimeout(
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${Math.floor(start.getTime() / 1000)}&period2=${Math.floor(end.getTime() / 1000)}&interval=1d`,
    );
    if (!r.ok) return null;
    const d: any = await r.json();
    const res = d?.chart?.result?.[0];
    if (!res) return null;
    const candles = yahooFxSeriesToCandles(
      res.timestamp ?? [],
      res.indicators?.quote?.[0] ?? {},
      false,
    );
    return candles.length > 0 ? candles : null;
  } catch {
    return null;
  }
}

// Velas horarias en USD (crypto, Coinbase): [time, low, high, open, close, volume]
async function fetchUsdHourlyCandles(
  id: string,
  granularity = 3600,
  hours = 25,
): Promise<Candle[] | null> {
  if (!CRYPTO_IDS.has(id)) return null;
  const end = new Date();
  const start = new Date(end.getTime() - hours * 3600000);
  const r = await fetchTimeout(
    `https://api.exchange.coinbase.com/products/${id}-USD/candles?granularity=${granularity}&start=${start.toISOString()}&end=${end.toISOString()}`,
  );
  if (!r.ok) throw new Error("coinbase");
  const rows: any[] = await r.json();
  return rows
    .map((row) => {
      const o = row[3];
      const h = row[2];
      const l = row[1];
      const c = row[4];
      // Igual que en las diarias: una vela real cumple h >= max(o,c) y
      // l <= min(o,c); un tick malo de Coinbase no debe dejar H < C en el tooltip.
      return {
        t: row[0] * 1000,
        o,
        h: Math.max(h, o, c),
        l: Math.min(l, o, c),
        c,
        v: row[5],
      };
    })
    .sort((a, b) => a.t - b.t);
}

// Velas DIARIAS reales OHLC en USD (crypto, Coinbase; divisas, Yahoo;
// commodities, Yahoo vía la API de Lens).
// A diferencia de fetchUsdDailyCloses (que solo guarda el cierre), aquí sí
// vienen el máximo y el mínimo reales del día: sin esto las velas diarias
// no tienen mecha, porque ratioDailyCandles ponía h = max(o,c) y
// l = min(o,c), o sea mecha cero por construcción.
// Saneado: se tira la vela si algún OHLC es <= 0, y si un extremo es un
// tick malo (low a menos de la mitad del cuerpo, o high a más del doble)
// se recorta al cuerpo, para que un solo dato malo no reviente la escala.
async function fetchUsdDailyOHLC(
  id: string,
  days: number,
): Promise<Candle[] | null> {
  // Divisas: OHLC real de Yahoo (ver fetchYahooFxOHLC). Commodities:
  // OHLC real de Yahoo (ver fetchYahooCommodityOHLC). USD no tiene
  // serie: vale 1 siempre; el llamador lo sintetiza si lo necesita.
  if (FOREX_IDS.has(id)) return fetchYahooFxOHLC(id, days);
  if (COMMODITY_IDS.has(id)) return fetchYahooCommodityOHLC(id, days);
  if (!CRYPTO_IDS.has(id)) return null;
  const end = new Date();
  const start = new Date(end.getTime() - (days + 2) * 86400000);
  // Chunks en paralelo (ver fetchUsdDailyClosesRange): 13 chunks
  // secuenciales eran ~6 s; en paralelo ~1 s.
  const ranges: { s: Date; e: Date }[] = [];
  let chunkStart = new Date(start);
  while (chunkStart <= end) {
    const chunkEnd = new Date(
      Math.min(end.getTime(), chunkStart.getTime() + 299 * 86400000),
    );
    ranges.push({ s: chunkStart, e: chunkEnd });
    chunkStart = new Date(chunkEnd.getTime() + 86400000);
  }
  const parts = await Promise.all(
    ranges.map(async ({ s, e }) => {
      const r = await fetchTimeout(
        `https://api.exchange.coinbase.com/products/${id}-USD/candles?granularity=86400&start=${s.toISOString()}&end=${e.toISOString()}`,
      );
      if (!r.ok) throw new Error("coinbase");
      const rows: any[] = await r.json();
      const out: Candle[] = [];
      rows.forEach((row) => {
        const o = row[3];
        const h = row[2];
        const l = row[1];
        const c = row[4];
        if (!(o > 0 && h > 0 && l > 0 && c > 0)) return;
        const lo = Math.min(o, c);
        const hi = Math.max(o, c);
        // Igual que en Yahoo: una vela real cumple h >= max(o,c) y
        // l <= min(o,c); un tick malo no debe dejar H < C en el tooltip.
        const hh = Math.max(h > 2 * hi ? hi : h, o, c);
        const ll = Math.min(l < 0.5 * lo ? lo : l, o, c);
        out.push({
          t: row[0] * 1000,
          o,
          h: hh,
          l: ll,
          c,
          v: row[5],
        });
      });
      return out;
    }),
  );
  return parts.flat().sort((a, b) => a.t - b.t);
}

// Búsqueda de la cotización para una fecha con carry-forward: si la
// serie de la cotización no tiene ese día (Yahoo/Frankfurter no publican
// fines de semana ni el día en curso; Coinbase sí tiene la vela de hoy), se
// usa la ÚLTIMA tasa conocida anterior, no se descarta la vela. Antes,
// descartar la vela de hoy y la de ayer hacía que la serie terminara
// el 4 dic y el precio "en vivo" fuera el cierre del 4 dic, con un
// "today" de -13,20% que en realidad era el cambio del 4 dic.
function lastKnownByDate<T>(
  rows: { date: string; value: T }[],
  date: string,
): T | undefined {
  let best: T | undefined;
  for (const r of rows) {
    if (r.date <= date) best = r.value;
    else break;
  }
  return best ?? rows[0]?.value;
}

// Inicio de hoy en UTC (ms): la vela diaria de hoy arranca a las 00:00 UTC.
function todayStartMs(): number {
  return new Date(dateStr(new Date()) + "T00:00:00Z").getTime();
}

// Vela de HOY en formación al final de una serie diaria: si la última
// vela publicada es de días atrás (forex no publica fines de semana ni
// el día en curso; la última es el viernes), se agrega la vela de hoy
// PLANA con el último cierre conocido (o=h=l=c=último cierre). NO es
// un precio inventado: es el arrastre del último cierre real, el mismo
// carry-forward que lastKnownByDate usa dentro del rango — solo que
// aquí extiende la serie hasta hoy en vez de cortarla el viernes. Sin
// esto la serie terminaba el 4 dic (3 dic en hora de México) y no se
// veía la vela de hoy formándose, aunque la pierna cripto sí tenía
// datos de hoy y el precio en vivo se movía. El tick en vivo actualiza
// esta vela (lastIsCurrent) con c/h/l reales. Si la serie ya llega a
// hoy (Coinbase sí publica la vela de hoy), no se agrega nada.
function extendLegToToday(candles: Candle[]): Candle[] {
  if (candles.length === 0) return candles;
  const last = candles[candles.length - 1];
  const today = todayStartMs();
  if (last.t >= today) return candles;
  return [
    ...candles,
    { t: today, o: last.c, h: last.c, l: last.c, c: last.c },
  ];
}

// Lo mismo para series de cierres diarios { date, t, usd }.
function extendClosesToToday(
  rows: { date: string; t: number; usd: number }[],
): { date: string; t: number; usd: number }[] {
  if (rows.length === 0) return rows;
  const last = rows[rows.length - 1];
  const today = todayStartMs();
  if (last.t >= today) return rows;
  return [
    ...rows,
    { date: dateStr(new Date(today)), t: today, usd: last.usd },
  ];
}

// Velas diarias de la relación con máximos/mínimos REALES (crypto/crypto):
// o y c son el ratio de los cierres, h/l el ratio de los extremos reales.
function ratioDailyCandlesOHLC(bot: Candle[], top: Candle[]): Candle[] {
  const topRows = top.map((c) => ({
    date: dateStr(new Date(c.t)),
    value: c,
  }));
  const out: Candle[] = [];
  for (const b of bot) {
    const t = lastKnownByDate(topRows, dateStr(new Date(b.t)));
    if (!t) continue;
    out.push({
      t: b.t,
      o: b.o / t.o,
      h: Math.max(b.h / t.o, b.h / t.c),
      l: Math.min(b.l / t.o, b.l / t.c),
      c: b.c / t.c,
      v: b.v,
    });
  }
  return out;
}

// OHLC diaria de las DOS piernas del par (crypto Coinbase, divisas
// Yahoo, USD = 1 constante). null si alguna pierna no tiene serie
// real: el llamador cae a los cierres de Frankfurter, como antes.
// Nunca tira excepción ni inventa datos.
async function pairDailyOHLC(
  assetId: string,
  quoteId: string,
  days: number,
): Promise<{ bot: Candle[]; top: Candle[] } | null> {
  const [botOHLC, topOHLC] = await Promise.all([
    fetchUsdDailyOHLC(assetId, days),
    fetchUsdDailyOHLC(quoteId, days),
  ]);
  // USD no tiene serie: vale 1 siempre. Velas constantes 1 en las
  // fechas de la otra pierna, para poder usar ratioDailyCandlesOHLC.
  const bot =
    botOHLC ??
    (assetId === "USD" && topOHLC
      ? topOHLC.map((c) => ({ t: c.t, o: 1, h: 1, l: 1, c: 1 }))
      : null);
  const top =
    topOHLC ??
    (quoteId === "USD" && botOHLC
      ? botOHLC.map((c) => ({ t: c.t, o: 1, h: 1, l: 1, c: 1 }))
      : null);
  if (!bot || bot.length === 0 || !top || top.length === 0) return null;
  // La serie debe llegar hasta HOY: cada pierna se extiende con su
  // vela de hoy en formación (ver extendLegToToday). La pierna
  // cripto ya trae la vela de hoy de Coinbase y no cambia; la pierna
  // forex queda plana en su último cierre hasta que el mercado
  // publique hoy, y el tick en vivo la actualiza.
  return { bot: extendLegToToday(bot), top: extendLegToToday(top) };
}

// Velas diarias OHLC del activo cotizadas con los cierres diarios de la
// comparación (caso BTC-USD: la comparación es USD = 1, así que es exacto;
// con comparación en divisa, el extremo real del activo se conserva y la
// comparación se toma constante dentro del día).
function ratioOHLCtoCloses(
  bot: Candle[],
  top: { date: string; t: number; usd: number }[],
): Candle[] {
  const topRows = top.map((d) => ({ date: d.date, value: d.usd }));
  const out: Candle[] = [];
  for (const b of bot) {
    const q = lastKnownByDate(topRows, dateStr(new Date(b.t)));
    if (!q) continue;
    out.push({
      t: b.t,
      o: b.o / q,
      h: b.h / q,
      l: b.l / q,
      c: b.c / q,
      v: b.v,
    });
  }
  return out;
}

// Velas diarias de la relación (1 unidad del activo de comparación en la
// referencia elegida), derivadas de cierres diarios reales.
function ratioDailyCandles(
  bottom: { date: string; t: number; usd: number }[],
  top: { date: string; t: number; usd: number }[],
): Candle[] {
  const topRows = top.map((d) => ({ date: d.date, value: d.usd }));
  const ratios = bottom
    .map((d) => {
      const q = lastKnownByDate(topRows, d.date);
      return q ? { t: d.t, ratio: d.usd / q } : null;
    })
    .filter((d): d is { t: number; ratio: number } => d !== null);
  const out: Candle[] = [];
  for (let i = 1; i < ratios.length; i++) {
    const o = ratios[i - 1].ratio;
    const c = ratios[i].ratio;
    out.push({ t: ratios[i].t, o, h: Math.max(o, c), l: Math.min(o, c), c });
  }
  return out;
}

// Serie invertida exacta: 1/x de cada OHLC (o=1/o, h=1/l, l=1/h,
// c=1/c), con las mismas fechas. El volumen NO se hereda: era del
// activo anterior (BTC-ETH → ETH-BTC mostraría volumen de BTC como
// si fuera de ETH); si el nuevo activo es crypto, su volumen real
// se pide y se fusiona por fecha en el efecto técnico. Al invertir el par (⇅)
// la serie nueva es la inversa de la que ya se tiene: no hace falta
// volver a fetchear 10 años y el precio invertido es exactamente
// 1/precio, no un fetch distinto que discrepe.
function invertCandles(candles: Candle[]): Candle[] {
  return candles.map((c) => ({
    t: c.t,
    o: 1 / c.o,
    h: 1 / c.l,
    l: 1 / c.h,
    c: 1 / c.c,
  }));
}

// Rango → días de historia diaria (salvo 1D, que es horaria en crypto).
// Todo = hasta 10 años: lo máximo que se pide de la fuente real, sin inventar
// días (Yahoo/Frankfurter no publican fines de semana; Coinbase va en bloques).
function rangeDays(range: CandleRange): number {
  const now = new Date();
  if (range === "1S") return 7;
  if (range === "1M") return 30;
  if (range === "3M") return 90;
  if (range === "YTD") {
    const jan1 = new Date(now.getFullYear(), 0, 1);
    return Math.max(
      2,
      Math.ceil((now.getTime() - jan1.getTime()) / 86400000),
    );
  }
  if (range === "1A") return 365;
  if (range === "5A") return 1825;
  if (range === "All") return 3650;
  return 7;
}

// Velas del activo (assetId) cotizado en la comparación (quoteId), como
// en la foto: BTC-USD = BTC en USD, con BTC de referencia y USD de
// comparación. Se llama con (topAsset.id, bottomAsset.id).
async function fetchCandles(
  assetId: string,
  quoteId: string,
  range: CandleRange,
  rates: Record<string, number>,
): Promise<{ candles: Candle[]; status: "ok" | "empty" }> {
  // Mismo activo arriba y abajo: el ratio es exactamente 1, sin
  // historia que dibujar. No se calculan velas ratio pierna por
  // pierna (eso daba 1,0008 en vez de 1,0000): sin velas, el precio
  // en vivo viene de convert(1, X, X) = 1 exacto y los cambios
  // quedan en "—".
  if (assetId === quoteId) return { candles: [], status: "empty" };
  // Sin precio en vivo del activo de comparación (commodity sin dato
  // de Yahoo): no se pueden construir velas ratio con NaN.
  if (
    COMMODITY_IDS.has(quoteId) &&
    !Number.isFinite(usdPerUnitNow(quoteId, rates))
  )
    return { candles: [], status: "empty" };
  // Un commodity como ACTIVO (ej. XAU-CHF) sí fetchea su propia serie
  // desde que tiene historia real (ver fetchYahooCommodityOHLC): antes
  // devolvía "no history" y solo existía invirtiendo el par contrario.
  const days = rangeDays(range);
  if (range === "1D") {
    if (CRYPTO_IDS.has(assetId)) {
      // Las dos piernas en paralelo: antes la segunda esperaba a la
      // primera y el 1D pagaba dos viajes seguidos.
      const [bot, top] = await Promise.all([
        fetchUsdHourlyCandles(assetId),
        CRYPTO_IDS.has(quoteId)
          ? fetchUsdHourlyCandles(quoteId)
          : Promise.resolve(null),
      ]);
      if (!bot || bot.length === 0) return { candles: [], status: "empty" };
      if (top) {
        const topByT = new Map(top.map((c) => [c.t, c]));
        const out = bot
          .filter((c) => topByT.has(c.t))
          .map((c) => {
            const t = topByT.get(c.t) as Candle;
            return {
              t: c.t,
              o: c.o / t.o,
              h: Math.max(c.h / t.o, c.h / t.c),
              l: Math.min(c.l / t.o, c.l / t.c),
              c: c.c / t.c,
            };
          });
        return { candles: out, status: out.length ? "ok" : "empty" };
      }
      const topUsd = usdPerUnitNow(quoteId, rates);
      // 1D con comparación no-cripto: las velas horarias se dividen
      // entre el precio en vivo (no hay historia horaria del commodity
      // ni de la divisa en 1D; la diaria sí es real). APROXIMADO y
      // acotado: en 24 h el oro se mueve ~1%, así que la forma es la
      // de la cripto y el nivel el precio en vivo; el precio grande y
      // el "today" sí son en vivo y correctos.
      return {
        candles: bot.map((c) => ({
          t: c.t,
          o: c.o / topUsd,
          h: c.h / topUsd,
          l: c.l / topUsd,
          c: c.c / topUsd,
        })),
        status: "ok",
      };
    }
    // divisas en 1D: OHLC real de Yahoo (mechas reales); si Yahoo
    // falla en alguna pierna, cierres de Frankfurter, como antes.
    const pair = await pairDailyOHLC(assetId, quoteId, 3);
    if (pair) {
      const out = ratioDailyCandlesOHLC(pair.bot, pair.top);
      return { candles: out, status: out.length ? "ok" : "empty" };
    }
    const [bot, top] = await Promise.all([
      fetchUsdDailyCloses(assetId, 3),
      fetchUsdDailyCloses(quoteId, 3),
    ]);
    if (!bot) return { candles: [], status: "empty" };
    if (!top) {
      // Sin historia de la comparación (commodity sin serie): "no
      // history", nunca la serie plana dividida entre el precio en
      // vivo. Esa era la ruta vieja (convertDailyCloses) y dejaba el
      // oro anclado a hoy en toda la historia.
      return { candles: [], status: "empty" };
    }
    const out = ratioDailyCandles(extendClosesToToday(bot), top);
    return { candles: out, status: out.length ? "ok" : "empty" };
  }
  // Rangos cortos crypto (1S por hora, 1M cada 6 h): línea densa y
  // quebrada como en el video de referencia, datos reales de Coinbase.
  if ((range === "1S" || range === "1M") && CRYPTO_IDS.has(assetId)) {
    const gran = range === "1S" ? 3600 : 21600;
    const hours = range === "1S" ? 7 * 24 + 1 : 30 * 24 + 6;
    const [bot, top] = await Promise.all([
      fetchUsdHourlyCandles(assetId, gran, hours).catch(() => null),
      CRYPTO_IDS.has(quoteId)
        ? fetchUsdHourlyCandles(quoteId, gran, hours).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (bot && bot.length > 0) {
      if (top && top.length > 0) {
        const topByT = new Map(top.map((c) => [c.t, c]));
        const out = bot
          .filter((c) => topByT.has(c.t))
          .map((c) => {
            const t = topByT.get(c.t) as Candle;
            return {
              t: c.t,
              o: c.o / t.o,
              h: Math.max(c.h / t.o, c.h / t.c),
              l: Math.min(c.l / t.o, c.l / t.c),
              c: c.c / t.c,
              v: c.v,
            };
          });
        if (out.length > 0) return { candles: out, status: "ok" };
      }
      const topUsd = usdPerUnitNow(quoteId, rates);
      if (Number.isFinite(topUsd) && topUsd > 0) {
        return {
          candles: bot.map((c) => ({
            t: c.t,
            o: c.o / topUsd,
            h: c.h / topUsd,
            l: c.l / topUsd,
            c: c.c / topUsd,
            v: c.v,
          })),
          status: "ok",
        };
      }
    }
  }
  // Crypto: velas diarias OHLC reales de Coinbase, con mecha real. La ruta
  // de cierres (ratioDailyCandles) dejaba h = max(o,c) y l = min(o,c), o sea
  // mecha cero en todos los rangos diarios — por eso faltaban las mechas.
  if (CRYPTO_IDS.has(assetId)) {
    // Las dos piernas en paralelo: antes la de la comparación esperaba
    // a que terminara la del activo (6 s + 1,4 s en BTC-MXN); ahora
    // cuesta lo que la más lenta de las dos.
    const [botOHLC, top] = await Promise.all([
      fetchUsdDailyOHLC(assetId, days),
      CRYPTO_IDS.has(quoteId) ||
      FOREX_IDS.has(quoteId) ||
      COMMODITY_IDS.has(quoteId)
        ? fetchUsdDailyOHLC(quoteId, days)
        : fetchUsdDailyCloses(quoteId, days),
    ]);
    if (botOHLC && botOHLC.length > 0) {
      if (CRYPTO_IDS.has(quoteId)) {
        const topOHLC = top as Candle[] | null;
        if (topOHLC && topOHLC.length > 0) {
          const out = ratioDailyCandlesOHLC(botOHLC, topOHLC);
          return { candles: out, status: out.length ? "ok" : "empty" };
        }
        // Sin OHLC de la comparación: se cae a sus cierres diarios,
        // como antes (caso casi imposible, pero no se pierde el camino).
        const topCloses = await fetchUsdDailyCloses(quoteId, days);
        if (topCloses) {
          const out = ratioOHLCtoCloses(botOHLC, topCloses);
          return { candles: out, status: out.length ? "ok" : "empty" };
        }
      } else {
        // Comparación en divisa: OHLC real de Yahoo si llegó (mechas
        // reales en las dos piernas); si no, cierres de Frankfurter.
        if (FOREX_IDS.has(quoteId)) {
          const topOHLC = top as Candle[] | null;
          if (topOHLC && topOHLC.length > 0) {
            const out = ratioDailyCandlesOHLC(botOHLC, topOHLC);
            return { candles: out, status: out.length ? "ok" : "empty" };
          }
          const topCloses = await fetchUsdDailyCloses(quoteId, days);
          if (topCloses) {
            const out = ratioOHLCtoCloses(botOHLC, topCloses);
            return { candles: out, status: out.length ? "ok" : "empty" };
          }
        } else if (COMMODITY_IDS.has(quoteId)) {
          // Comparación en commodity: OHLC real de Yahoo (vía la API
          // de Lens). Si no hay historia, "no history": antes se
          // dividía entre el precio en vivo y el oro quedaba plano en
          // toda la historia (BTC-XAU +6000% en vez de +1780%).
          const topOHLC = top as Candle[] | null;
          if (topOHLC && topOHLC.length > 0) {
            const out = ratioDailyCandlesOHLC(botOHLC, topOHLC);
            return { candles: out, status: out.length ? "ok" : "empty" };
          }
          return { candles: [], status: "empty" };
        } else {
          const topCloses = top as
            | { date: string; t: number; usd: number }[]
            | null;
          if (topCloses) {
            const out = ratioOHLCtoCloses(botOHLC, topCloses);
            return { candles: out, status: out.length ? "ok" : "empty" };
          }
        }
      }
      // Último recurso APROXIMADO: solo se llega aquí si fallaron OHLC
      // y cierres de la comparación (crypto/divisa). La forma es la del
      // activo y el nivel el tipo en vivo; nunca es el camino de un
      // commodity (esos devuelven "no history" arriba, no una serie
      // plana disfrazada).
      const topUsd = usdPerUnitNow(quoteId, rates);
      const out = botOHLC.map((c) => ({
        t: c.t,
        o: c.o / topUsd,
        h: c.h / topUsd,
        l: c.l / topUsd,
        c: c.c / topUsd,
      }));
      return { candles: out, status: out.length ? "ok" : "empty" };
    }
  }
  // Divisas: OHLC real de Yahoo (mechas reales en las dos piernas);
  // si Yahoo falla en alguna pierna, cierres de Frankfurter, como
  // antes. Las dos piernas en paralelo, igual que en crypto.
  const pair = await pairDailyOHLC(assetId, quoteId, days);
  if (pair) {
    const out = ratioDailyCandlesOHLC(pair.bot, pair.top);
    return { candles: out, status: out.length ? "ok" : "empty" };
  }
  const [bot, top] = await Promise.all([
    fetchUsdDailyCloses(assetId, days),
    fetchUsdDailyCloses(quoteId, days),
  ]);
  if (!bot) return { candles: [], status: "empty" };
  if (!top) {
    // Sin historia de la comparación (commodity sin serie): "no
    // history", nunca la serie plana dividida entre el precio en vivo
    // (la ruta vieja, convertDailyCloses, dejaba el oro anclado a hoy
    // en toda la historia: CHF-XAU +18% en vez de -63%).
    return { candles: [], status: "empty" };
  }
  const out = ratioDailyCandles(extendClosesToToday(bot), top);
  return { candles: out, status: out.length ? "ok" : "empty" };
}

// ─── Gráfica de velas ─────────────────────────────────────────────────────────
// Como en la foto de referencia: teal si sube, rojo si baja. Escala de precios
// a la izquierda, años abajo cuando el rango cubre más de un año, línea
// punteada en el último precio. Escala logarítmica cuando max/min es mayor a
// 5x (si no, en rangos largos los primeros años se aplastan).
const CANDLE_UP = "#26a69a";
const CANDLE_DOWN = "#ef5350";
// Ancho reservado a la izquierda de la gráfica de velas (escala de precios).
// Ancho reservado a la izquierda (escala de precios). Era 54px y las
// etiquetas largas se cortaban por el borde ("1.500.000" se veía
// "500.000"); 68px caben "1.500.000" y "0,0000011" en Inter 600 11px.
const CANDLE_LEFT_PAD = 68;

// Ventana visible del zoom de velas: recorta start/count a la serie.
// Límite: nunca menos de 1 vela ni más de toda la serie.
function clampCandleView(
  start: number,
  count: number,
  total: number,
): { start: number; count: number } {
  const c = Math.max(1, Math.min(total, Math.round(count)));
  const s = Math.max(0, Math.min(Math.max(0, total - c / 2), Math.round(start)));
  return { start: s, count: c };
}

// Formato de la foto: número plano con punto de miles y coma decimal
// (es-ES), sin símbolo. 43.293 USD, 240.000, 55.000, 12.500, 3.100, 750.
function fmtPhoto(v: number): string {
  const a = Math.abs(v);
  // Decimales por cifras significativas: para valores diminutos (ej.
  // MXN-BTC = 0,00000111) 6 decimales redondean a 0,000001 y se pierde
  // el precio y el cambio absoluto (+0). Se muestran 2 cifras
  // significativas, hasta 8 decimales.
  const decimals =
    a >= 1000
      ? 0
      : a >= 100
        ? 2
        : a >= 1
          ? 2
          : a >= 0.01
            ? 4
            : a > 0
              ? Math.min(8, Math.max(6, 2 - Math.floor(Math.log10(a)) - 1))
              : 6;
  return v.toLocaleString("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

// Cambio absoluto (today / rango / crosshair): los decimales se eligen
// por la magnitud del PRECIO de referencia, no por la del cambio. Si
// no, un cambio casi cero en un activo caro se ve como ruido crudo
// (oro a 3.743,7 con cambio +0,000049 en domingo) en vez de +0.
function fmtAbsChange(v: number, refPrice: number): string {
  const a = Math.abs(refPrice);
  const decimals =
    a >= 1000
      ? 0
      : a >= 1
        ? 2
        : a >= 0.01
          ? 4
          : a > 0
            ? Math.min(8, Math.max(6, 2 - Math.floor(Math.log10(a)) - 1))
            : 6;
  return v.toLocaleString("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function fmtScale(v: number): string {
  // etiquetas del eje: enteros con punto de miles como en la foto; con
  // decimales solo cuando el valor es pequeño (< 10). En valores
  // diminutos (MXN-BTC ~0,000001) 4 decimales colapsan todas las
  // etiquetas log a "0,0001" y "0": se usan 2 cifras significativas.
  const a = Math.abs(v);
  const decimals =
    a >= 10
      ? 0
      : a >= 1
        ? 2
        : a > 0
          ? Math.min(8, Math.max(4, 2 - Math.floor(Math.log10(a)) - 1))
          : 4;
  return v.toLocaleString("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

// Redondeo a 2 cifras significativas, para las etiquetas de la escala log.
function round2sig(v: number): number {
  if (v === 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(Math.abs(v))) - 1);
  return Math.round(v / p) * p;
}

// ─── Datos clave + datos técnicos (hoja de velas) ───────────────────────────
// Todo real, nada inventado: CoinGecko (market cap, volumen 24h, ATH,
// supply) y volumen real de las velas de Coinbase; indicadores calculados
// con las velas reales del par. Lo que no tiene fuente gratuita fiable sin
// key (Open Interest, Liquidations) se muestra "—", nunca un número inventado.

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  AVAX: "avalanche-2",
  DOT: "polkadot",
};

type CgRow = {
  market_cap: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number | null;
  ath: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
} | null;

async function fetchCoinGecko(id: string): Promise<CgRow> {
  const cg = COINGECKO_IDS[id];
  if (!cg) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  let r: Response;
  try {
    r = await fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${cg}`,
      { signal: ctrl.signal },
    );
  } finally {
    clearTimeout(timer);
  }
  if (!r.ok) throw new Error("coingecko");
  const rows: any[] = await r.json();
  if (!rows || rows.length === 0) return null;
  const d = rows[0];
  return {
    market_cap: typeof d.market_cap === "number" ? d.market_cap : null,
    fully_diluted_valuation:
      typeof d.fully_diluted_valuation === "number"
        ? d.fully_diluted_valuation
        : null,
    total_volume: typeof d.total_volume === "number" ? d.total_volume : null,
    ath: typeof d.ath === "number" ? d.ath : null,
    circulating_supply:
      typeof d.circulating_supply === "number" ? d.circulating_supply : null,
    total_supply: typeof d.total_supply === "number" ? d.total_supply : null,
  };
}

// Formato compacto como en el video: 5,74K · 264,37M · 857,42B (es-ES).
function fmtCompact(v: number): string {
  const a = Math.abs(v);
  const num = (x: number) =>
    x.toLocaleString("es-ES", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (a >= 1e12) return `${num(v / 1e12)}T`;
  if (a >= 1e9) return `${num(v / 1e9)}B`;
  if (a >= 1e6) return `${num(v / 1e6)}M`;
  if (a >= 1e3) return `${num(v / 1e3)}K`;
  return num(v);
}

// ─── Indicadores técnicos (sobre cierres/OHLC reales del par) ───────────────
type TechAction = "Buy" | "Sell" | "Neutral";
type TechRow = { name: string; value: number | null; action: TechAction };

function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (i === period - 1) {
      let s = 0;
      for (let j = 0; j < period; j++) s += values[j];
      prev = s / period;
    } else if (i >= period) {
      prev = values[i] * k + (prev as number) * (1 - k);
    }
    out[i] = prev;
  }
  return out;
}

function wma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let s = 0;
    for (let j = 0; j < period; j++) s += values[i - j] * (period - j);
    out[i] = s / denom;
  }
  return out;
}

function last<T>(arr: (T | null)[]): T | null {
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i] !== null) return arr[i];
  return null;
}

function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgG = gain / period;
  let avgL = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgG = (avgG * (period - 1) + Math.max(d, 0)) / period;
    avgL = (avgL * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (avgL === 0) return 100;
  return 100 - 100 / (1 + avgG / avgL);
}

function stochK(candles: Candle[], period = 14): number | null {
  if (candles.length < period) return null;
  const lastN = candles.slice(-period);
  const hh = Math.max(...lastN.map((c) => c.h));
  const ll = Math.min(...lastN.map((c) => c.l));
  if (hh === ll) return 50;
  const raw = lastN.map((c) => ((c.c - ll) / (hh - ll)) * 100);
  const k = sma(raw, 3);
  return last(k);
}

function cci(candles: Candle[], period = 20): number | null {
  if (candles.length < period) return null;
  const tp = candles.map((c) => (c.h + c.l + c.c) / 3);
  const m = last(sma(tp, period));
  if (m === null) return null;
  const slice = tp.slice(-period);
  const md =
    slice.reduce((s, v) => s + Math.abs(v - m), 0) / period;
  if (md === 0) return 0;
  return (tp[tp.length - 1] - m) / (0.015 * md);
}

function adx(candles: Candle[], period = 14): number | null {
  if (candles.length < period * 2 + 1) return null;
  const tr: number[] = [];
  const plus: number[] = [];
  const minus: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].h;
    const l = candles[i].l;
    const pc = candles[i - 1].c;
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    const up = h - candles[i - 1].h;
    const dn = candles[i - 1].l - l;
    plus.push(up > dn && up > 0 ? up : 0);
    minus.push(dn > up && dn > 0 ? dn : 0);
  }
  const wilder = (arr: number[]): number[] => {
    const out: number[] = [];
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
      if (i < period) {
        s += arr[i];
        out.push(i === period - 1 ? s : 0);
      } else {
        out.push((out[i - 1] * (period - 1) + arr[i]) / period);
      }
    }
    return out;
  };
  const str = wilder(tr);
  const sp = wilder(plus);
  const sm = wilder(minus);
  const dx: number[] = [];
  for (let i = period - 1; i < str.length; i++) {
    if (str[i] === 0) {
      dx.push(0);
      continue;
    }
    const diP = (100 * sp[i]) / str[i];
    const diM = (100 * sm[i]) / str[i];
    dx.push(diP + diM === 0 ? 0 : (100 * Math.abs(diP - diM)) / (diP + diM));
  }
  return last(sma(dx, period));
}

function awesomeOsc(candles: Candle[]): number | null {
  const med = candles.map((c) => (c.h + c.l) / 2);
  const a = last(sma(med, 5));
  const b = last(sma(med, 34));
  if (a === null || b === null) return null;
  return a - b;
}

function macdLevel(closes: number[]): number | null {
  const e12 = last(ema(closes, 12));
  const e26 = last(ema(closes, 26));
  if (e12 === null || e26 === null) return null;
  return e12 - e26;
}

function stochRsi(closes: number[]): number | null {
  if (closes.length < 14 + 14) return null;
  const rsiSeries: number[] = [];
  for (let i = 14; i < closes.length; i++) {
    const v = rsi(closes.slice(0, i + 1), 14);
    if (v !== null) rsiSeries.push(v);
  }
  if (rsiSeries.length < 14) return null;
  const slice = rsiSeries.slice(-14);
  const hh = Math.max(...slice);
  const ll = Math.min(...slice);
  if (hh === ll) return 50;
  const raw = slice.map((v) => ((v - ll) / (hh - ll)) * 100);
  return last(sma(raw, 3));
}

function williamsR(candles: Candle[], period = 14): number | null {
  if (candles.length < period) return null;
  const lastN = candles.slice(-period);
  const hh = Math.max(...lastN.map((c) => c.h));
  const ll = Math.min(...lastN.map((c) => c.l));
  if (hh === ll) return -50;
  return (-100 * (hh - candles[candles.length - 1].c)) / (hh - ll);
}

function bullBear(candles: Candle[], closes: number[]): number | null {
  const e13 = last(ema(closes, 13));
  if (e13 === null) return null;
  const c = candles[candles.length - 1];
  return (c.h + c.l) / 2 - e13;
}

function ultimateOsc(candles: Candle[]): number | null {
  if (candles.length < 28 + 1) return null;
  const bp: number[] = [];
  const tr: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const pc = candles[i - 1].c;
    const l = candles[i].l;
    const h = candles[i].h;
    bp.push(candles[i].c - Math.min(l, pc));
    tr.push(Math.max(h, pc) - Math.min(l, pc));
  }
  const avg = (arr: number[], n: number) => {
    const s = arr.slice(-n);
    return s.reduce((a, b) => a + b, 0) / n;
  };
  const a7 = avg(bp, 7) / avg(tr, 7);
  const a14 = avg(bp, 14) / avg(tr, 14);
  const a28 = avg(bp, 28) / avg(tr, 28);
  return 100 * ((4 * a7 + 2 * a14 + a28) / 7);
}

function hullMA(closes: number[], period = 9): number | null {
  const half = Math.floor(period / 2);
  const wHalf = wma(closes, half);
  const wFull = wma(closes, period);
  const diff = closes.map((_, i) =>
    wHalf[i] !== null && wFull[i] !== null
      ? 2 * (wHalf[i] as number) - (wFull[i] as number)
      : 0,
  );
  const start = closes.findIndex((_, i) => wHalf[i] !== null && wFull[i] !== null);
  if (start < 0) return null;
  const h = wma(diff.slice(start), Math.round(Math.sqrt(period)));
  return last(h);
}

function vwma(candles: Candle[], closes: number[], period = 20): number | null {
  if (candles.length < period) return null;
  const slice = candles.slice(-period);
  if (slice.some((c) => c.v === undefined || c.v === null)) return null;
  let num = 0;
  let den = 0;
  for (let i = 0; i < period; i++) {
    num += closes[closes.length - period + i] * (slice[i].v as number);
    den += slice[i].v as number;
  }
  return den === 0 ? null : num / den;
}

function kijun(candles: Candle[], period = 26): number | null {
  if (candles.length < period) return null;
  const lastN = candles.slice(-period);
  return (
    (Math.max(...lastN.map((c) => c.h)) +
      Math.min(...lastN.map((c) => c.l))) /
    2
  );
}

function oscAction(kind: string, v: number | null): TechAction {
  if (v === null) return "Neutral";
  switch (kind) {
    case "rsi":
      return v > 70 ? "Sell" : v < 30 ? "Buy" : "Neutral";
    case "stoch":
      return v > 80 ? "Sell" : v < 20 ? "Buy" : "Neutral";
    case "cci":
      return v > 100 ? "Sell" : v < -100 ? "Buy" : "Neutral";
    case "adx":
      return "Neutral"; // ADX mide fuerza, no dirección
    case "ao":
    case "momentum":
    case "macd":
    case "bbp":
      return v > 0 ? "Buy" : v < 0 ? "Sell" : "Neutral";
    case "stochrsi":
      return v > 80 ? "Sell" : v < 20 ? "Buy" : "Neutral";
    case "williams":
      return v > -20 ? "Sell" : v < -80 ? "Buy" : "Neutral";
    case "uo":
      return v > 70 ? "Sell" : v < 30 ? "Buy" : "Neutral";
    default:
      return "Neutral";
  }
}

function computeTechnical(candles: Candle[]): {
  oscillators: TechRow[];
  movingAverages: TechRow[];
  pivots: { classic: number[]; fib: number[]; camarilla: number[]; wood: number[] } | null;
} | null {
  if (candles.length < 30) return null;
  const closes = candles.map((c) => c.c);
  const close = closes[closes.length - 1];
  const oscDefs: { name: string; kind: string; v: number | null }[] = [
    { name: "RSI (14)", kind: "rsi", v: rsi(closes, 14) },
    { name: "Stochastic %K (14, 3, 3)", kind: "stoch", v: stochK(candles, 14) },
    { name: "Commodity Channel Index (20)", kind: "cci", v: cci(candles, 20) },
    { name: "Average Directional Index (14)", kind: "adx", v: adx(candles, 14) },
    { name: "Awesome Oscillator", kind: "ao", v: awesomeOsc(candles) },
    { name: "Momentum (10)", kind: "momentum", v: closes.length > 10 ? close - closes[closes.length - 11] : null },
    { name: "MACD Level (12, 26)", kind: "macd", v: macdLevel(closes) },
    { name: "Stochastic RSI Fast (3, 3, 14, 14)", kind: "stochrsi", v: stochRsi(closes) },
    { name: "Williams %R (14)", kind: "williams", v: williamsR(candles, 14) },
    { name: "Bull Bear Power", kind: "bbp", v: bullBear(candles, closes) },
    { name: "Ultimate Oscillator (7, 14, 28)", kind: "uo", v: ultimateOsc(candles) },
  ];
  const oscillators: TechRow[] = oscDefs.map((d) => ({
    name: d.name,
    value: d.v,
    action: oscAction(d.kind, d.v),
  }));

  const maDefs: { name: string; v: number | null }[] = [];
  for (const p of [10, 20, 30, 50, 100, 200]) {
    maDefs.push({ name: `EMA (${p})`, v: last(ema(closes, p)) });
    maDefs.push({ name: `SMA (${p})`, v: last(sma(closes, p)) });
  }
  maDefs.push({ name: "Hull Moving Average (9)", v: hullMA(closes, 9) });
  maDefs.push({ name: "Volume Weighted Moving Average (20)", v: vwma(candles, closes, 20) });
  maDefs.push({ name: "Ichimoku Base Line (9, 26, 52, 26)", v: kijun(candles, 26) });
  const movingAverages: TechRow[] = maDefs.map((d) => ({
    name: d.name,
    value: d.v,
    action:
      d.v === null ? "Neutral" : close > d.v ? "Buy" : close < d.v ? "Sell" : "Neutral",
  }));

  // Pivots con el OHLC real del día anterior (penúltima vela diaria).
  let pivots: { classic: number[]; fib: number[]; camarilla: number[]; wood: number[] } | null = null;
  if (candles.length >= 2) {
    const prev = candles[candles.length - 2];
    const H = prev.h;
    const L = prev.l;
    const C = prev.c;
    const range = H - L;
    const P = (H + L + C) / 3;
    const classic = [
      H + 2 * (P - L),
      P + range,
      2 * P - L,
      P,
      2 * P - H,
      P - range,
      L - 2 * (H - P),
    ];
    const fib = [
      P + range,
      P + 0.618 * range,
      P + 0.382 * range,
      P,
      P - 0.382 * range,
      P - 0.618 * range,
      P - range,
    ];
    const camarilla = [
      C + 0.275 * range,
      C + 0.183 * range,
      C + 0.0916 * range,
      P,
      C - 0.0916 * range,
      C - 0.183 * range,
      C - 0.275 * range,
    ];
    const Pw = (H + L + 2 * C) / 4;
    const wood = [
      H + 2 * (Pw - L),
      Pw + range,
      2 * Pw - L,
      Pw,
      2 * Pw - H,
      Pw - range,
      L - 2 * (H - Pw),
    ];
    pivots = { classic, fib, camarilla, wood };
  }
  return { oscillators, movingAverages, pivots };
}

function countsOf(rows: TechRow[]): { sell: number; neutral: number; buy: number } {
  let sell = 0;
  let neutral = 0;
  let buy = 0;
  for (const r of rows) {
    if (r.action === "Sell") sell++;
    else if (r.action === "Buy") buy++;
    else neutral++;
  }
  return { sell, neutral, buy };
}

// -1 (fuerte venta) a +1 (fuerte compra), por proporción de Buy vs Sell.
function gaugeScore(rows: TechRow[]): number {
  if (rows.length === 0) return 0;
  const c = countsOf(rows);
  return (c.buy - c.sell) / rows.length;
}

function verdictFromScore(score: number): { label: string; color: string } {
  if (score <= -0.6) return { label: "Strong Sell", color: "#ef5350" };
  if (score <= -0.2) return { label: "Sell", color: "#ef5350" };
  if (score < 0.2) return { label: "Neutral", color: "rgba(255,255,255,0.55)" };
  if (score < 0.6) return { label: "Buy", color: "#3b82f6" };
  return { label: "Strong Buy", color: "#3b82f6" };
}

// Velocímetro semicircular como en el video: 5 arcos (Strong Sell rojo,
// Sell rojo oscuro, Neutral gris, Buy azul, Strong Buy azul) y aguja blanca.
function Gauge({ score, size = 220 }: { score: number; size?: number }) {
  const cx = size / 2;
  const cy = size * 0.48;
  const r = size * 0.38;
  const arcColors = ["#ef5350", "#b91c1c", "#6b7280", "#3b82f6", "#2563eb"];
  const seg = 180 / 5;
  const gap = 2.5;
  const polar = (deg: number, rad: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: cx + rad * Math.cos(a), y: cy - rad * Math.sin(a) };
  };
  const arcPath = (a0: number, a1: number) => {
    const p0 = polar(a0, r);
    const p1 = polar(a1, r);
    return `M ${p0.x} ${p0.y} A ${r} ${r} 0 0 1 ${p1.x} ${p1.y}`;
  };
  const angle = 180 - ((score + 1) / 2) * 180;
  const tip = polar(angle, r - 14);
  return (
    <svg
      width={size}
      height={size * 0.55}
      viewBox={`0 0 ${size} ${size * 0.55}`}
      style={{ display: "block", margin: "0 auto" }}
      aria-hidden="true"
    >
      {arcColors.map((color, i) => (
        <path
          key={i}
          d={arcPath(180 - i * seg - gap / 2, 180 - (i + 1) * seg + gap / 2)}
          stroke={color}
          strokeWidth={size * 0.045}
          strokeLinecap="round"
          fill="none"
        />
      ))}
      <line
        x1={cx}
        y1={cy}
        x2={tip.x}
        y2={tip.y}
        stroke="#fff"
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={size * 0.02} fill="#fff" />
    </svg>
  );
}

// Cajita de conteos Sell / Neutral / Buy como en el video.
function CountsBox({ sell, neutral, buy }: { sell: number; neutral: number; buy: number }) {
  const cell = (label: string, n: number) => (
    <div style={{ flex: 1, textAlign: "center" }}>
      <div
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontWeight: 600,
          fontSize: 13,
          color: "rgba(255,255,255,0.75)",
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontWeight: 800,
          fontSize: 18,
          color: "#fff",
          marginTop: 2,
        }}
      >
        {n}
      </div>
    </div>
  );
  return (
    <div
      style={{
        display: "flex",
        background: "rgba(255,255,255,0.10)",
        borderRadius: 12,
        padding: "10px 8px",
        width: "fit-content",
        margin: "10px auto 0",
        gap: 24,
      }}
    >
      {cell("Sell", sell)}
      {cell("Neutral", neutral)}
      {cell("Buy", buy)}
    </div>
  );
}

// Fila etiqueta izquierda / valor derecha, como en Key Statistics del video.
function StatRow({
  label,
  value,
  suffix,
}: {
  label: string;
  value: string;
  suffix?: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        gap: 12,
        padding: "11px 0",
        borderBottom: "1px solid rgba(255,255,255,0.05)",
      }}
    >
      <span
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontSize: 14,
          color: "rgba(255,255,255,0.85)",
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontWeight: 700,
          fontSize: 14,
          color: "#fff",
          textAlign: "right",
          whiteSpace: "nowrap",
        }}
      >
        {value}
        {suffix ? (
          <span
            style={{
              fontSize: 10,
              color: "rgba(255,255,255,0.45)",
              fontWeight: 600,
            }}
          >
            {" "}
            {suffix}
          </span>
        ) : null}
      </span>
    </div>
  );
}

// Bloque velocímetro + título + veredicto + cajita de conteos (vista detalle).
function TechGaugeBlock({ title, rows }: { title: string; rows: TechRow[] }) {
  const score = gaugeScore(rows);
  const v = verdictFromScore(score);
  const c = countsOf(rows);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "18px 0 4px",
      }}
    >
      <Gauge score={score} size={210} />
      <div
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontWeight: 700,
          fontSize: 15,
          color: "rgba(255,255,255,0.75)",
          marginTop: 4,
        }}
      >
        {title}
      </div>
      <div
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontWeight: 800,
          fontSize: 20,
          color: v.color,
          marginTop: 2,
        }}
      >
        {v.label}
      </div>
      <CountsBox sell={c.sell} neutral={c.neutral} buy={c.buy} />
    </div>
  );
}

// Tabla Nombre / Valor / Acción (osciladores y medias móviles).
function TechTable({ title, rows }: { title: string; rows: TechRow[] }) {
  const head = {
    fontFamily: "Inter, system-ui, -apple-system, sans-serif",
    fontSize: 12,
    color: "rgba(255,255,255,0.45)",
  } as const;
  return (
    <div style={{ padding: "22px 16px 0" }}>
      <h3
        style={{
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          fontWeight: 800,
          fontSize: 18,
          color: "#fff",
          letterSpacing: "-0.01em",
          marginBottom: 6,
        }}
      >
        {title}
      </h3>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "8px 0",
          borderBottom: "1px solid rgba(255,255,255,0.10)",
          ...head,
        }}
      >
        <span>Name</span>
        <span style={{ display: "flex", gap: 16 }}>
          <span style={{ width: 84, textAlign: "right" }}>Value</span>
          <span style={{ width: 52, textAlign: "right" }}>Action</span>
        </span>
      </div>
      {rows.map((r) => {
        const color =
          r.action === "Buy"
            ? "#3b82f6"
            : r.action === "Sell"
              ? "#ef5350"
              : "rgba(255,255,255,0.45)";
        return (
          <div
            key={r.name}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              padding: "11px 0",
              borderBottom: "1px solid rgba(255,255,255,0.05)",
            }}
          >
            <span
              style={{
                fontFamily: "Inter, system-ui, -apple-system, sans-serif",
                fontSize: 13,
                color: "rgba(255,255,255,0.85)",
                flex: 1,
              }}
            >
              {r.name}
            </span>
            <span
              style={{
                fontFamily: "Inter, system-ui, -apple-system, sans-serif",
                fontSize: 13,
                color: "rgba(255,255,255,0.9)",
                width: 84,
                textAlign: "right",
                whiteSpace: "nowrap",
              }}
            >
              {r.value === null ? "—" : fmtPhoto(r.value)}
            </span>
            <span
              style={{
                fontFamily: "Inter, system-ui, -apple-system, sans-serif",
                fontSize: 13,
                color,
                width: 52,
                textAlign: "right",
              }}
            >
              {r.action}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function CandleChart({
  candles,
  seriesKey,
  mode,
}: {
  candles: Candle[];
  // "line": pura línea de cierres en el azul de comparison, sin zoom.
  // "candles": velas completas con zoom y crosshair O/H/L/C.
  mode: "line" | "candles";
  // Clave par+rango: la vista (zoom) solo se resetea cuando cambia la
  // SERIE (otro par u otro rango), no cuando el tick en vivo actualiza
  // la última vela — antes el array nuevo cada 30 s reseteaba el zoom y
  // podía redibujar la gráfica con otra escala.
  seriesKey: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Ventana visible del zoom: qué tramo de la serie se está viendo.
  // null = serie completa. El pinch/wheel cambia start/count; al cambiar
  // la serie (rango o activo) se vuelve a la vista completa.
  const [view, setView] = useState<{ start: number; count: number } | null>(
    null,
  );
  const viewRef = useRef<{ start: number; count: number } | null>(null);
  useEffect(() => {
    viewRef.current = null;
    setView(null);
  }, [seriesKey]);
  const visible = useMemo(
    () =>
      view
        ? candles.slice(
            view.start,
            Math.min(candles.length, view.start + view.count),
          )
        : candles,
    [candles, view],
  );

  // Mechas: en rangos largos (Todo = ~3.650 velas diarias) cada vela
  // queda de menos de 1px y la mecha no se ve, por eso en el video
  // nunca se ven así. Se agrupan las velas visibles en ~100 barras
  // (O = primera apertura, H = máximo, L = mínimo, C = último cierre,
  // datos reales, sin inventar nada): cada vela tiene ancho y mecha
  // visibles, como en el video — en Todo se ven ~70-100 velas, como en
  // el ejemplo. Con zoom no hay agrupación.
  // La fecha de la barra es la de su ÚLTIMA vela (la más reciente),
  // no la de la primera: antes era g[0].t y la última barra decía
  // 22-23 nov aunque agregaba datos hasta hoy (7 dic), así que el
  // crosshair hacía ver la historia desactualizada dos semanas.
  const displayed = useMemo(() => {
    if (mode === "line") return visible;
    // Igual que la Preview: el tamaño de agrupación depende del zoom
    // (view.count), no de cuántas velas quedan visibles al arrastrar
    // más allá del final; y los grupos se alinean al índice global,
    // así al mover la gráfica las velas no se reagrupan ni saltan.
    const total = view ? view.count : candles.length;
    if (total <= 100) return visible;
    const bucket = Math.ceil(total / 100);
    const out: Candle[] = [];
    const startOffset = view ? view.start % bucket : 0;
    for (
      let i = startOffset === 0 ? 0 : -(bucket - startOffset);
      i < visible.length;
      i += bucket
    ) {
      const g = visible.slice(Math.max(0, i), i + bucket);
      if (g.length === 0) continue;
      out.push({
        t: g[g.length - 1].t,
        t0: g[0].t,
        o: g[0].o,
        h: Math.max(...g.map((c) => c.h)),
        l: Math.min(...g.map((c) => c.l)),
        c: g[g.length - 1].c,
      });
    }
    return out;
  }, [visible, mode, view, candles.length]);

  // Crosshair de un dedo (o mouse): fracción 0..1 de la gráfica.
  // null = apagado. Se guarda también en ref para usarlo en el draw
  // sin re-crear los listeners de gestos.
  const [crossFrac, setCrossFrac] = useState<number | null>(null);
  const crossRef = useRef<number | null>(null);
  useEffect(() => {
    crossRef.current = crossFrac;
  }, [crossFrac]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const cW = canvas.offsetWidth;
      const cH = canvas.offsetHeight;
      if (!cW || !cH) return;
      canvas.width = cW * dpr;
      canvas.height = cH * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cW, cH);
      if (displayed.length === 0) return;
      const leftPad = 0;
      const bottomPad = 16;
      const plotW = cW - leftPad;
      const plotH = cH - bottomPad;
      // min/max solo del tramo visible: al hacer zoom el eje Y se
      // recalcula al rango que se está viendo, como en el video.
      const all = displayed.flatMap((c) => [c.h, c.l]);
      let min = Math.min(...all);
      let max = Math.max(...all);
      if (min === max) {
        min *= 0.999;
        max *= 1.001;
      }
      // La escala log se decide con el rango REAL, antes del margen.
      // Antes el margen del 8% se restaba en lineal (min -= (max-min)*0.08):
      // en Todo eso dejaba min negativo y apagaba la log, y toda la
      // historia de 2016-2020 (precios < $20.000) quedaba aplastada en una
      // línea abajo, sin mechas visibles. En log el margen es
      // multiplicativo, así min nunca se vuelve negativo.
      const useLog = min > 0 && max / min > 5;
      if (useLog) {
        min /= 1.08;
        max *= 1.08;
      } else {
        const pad = (max - min) * 0.08;
        min -= pad;
        max += pad;
      }
      const logMin = Math.log(min);
      const logMax = Math.log(max);
      const toY = (v: number) =>
        useLog
          ? ((logMax - Math.log(Math.max(v, min))) / (logMax - logMin)) *
              (plotH - 8) +
            4
          : ((max - v) / (max - min)) * (plotH - 8) + 4;
      const slots =
        mode === "candles" && view
          ? view.count <= 100
            ? view.count
            : Math.ceil(view.count / Math.ceil(view.count / 100))
          : displayed.length;
      const toX = (i: number) =>
        mode === "line"
          ? displayed.length > 1
            ? (i / (displayed.length - 1)) * (cW - 10)
            : cW / 2
          : leftPad + ((i + 0.5) / slots) * plotW;
      // cuadrícula + escala de precios a la izquierda, como en la foto:
      // en log, 8 etiquetas redondeadas a 2 cifras (240.000, 55.000,
      // 12.500, 3.100, 750, 190, 45, 10); en lineal, 5 filas.
      const rows = useLog ? 7 : 4;
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.020)";
      ctx.lineWidth = 0.5;
      let prevLabel = "";
      const yLabels: { label: string; y: number }[] = [];
      for (let r = 0; r <= rows; r++) {
        const raw = useLog
          ? Math.exp(logMax - (r / rows) * (logMax - logMin))
          : max - (r / rows) * (max - min);
        const v = useLog ? round2sig(raw) : raw;
        const y = toY(v);
        ctx.beginPath();
        ctx.moveTo(leftPad, y);
        ctx.lineTo(cW, y);
        ctx.stroke();
        const label = fmtScale(v);
        if (label === prevLabel) continue;
        prevLabel = label;
        // La etiqueta de arriba caía en y=4 con baseline en el medio y
        // el glifo se cortaba por el borde superior del canvas (se veía
        // la de arriba partida). La línea de cuadrícula y las velas se
        // quedan donde estaban; solo la etiqueta se baja lo justo para
        // que quepa entera dentro del canvas.
        const labelY = Math.max(8, Math.min(plotH - 2, y));
        yLabels.push({ label, y: labelY });
      }
      ctx.restore();
      // eje X: etiquetas del rango VISIBLE, se mueven con el zoom.
      // >365 días: años pares como en la foto (2014 2016 2018 2020 2022
      // 2024 2026); 30–365 días: mes; ≤30 días: día. Nunca se empalman.
      const spanDays =
        (displayed[displayed.length - 1].t - displayed[0].t) / 86400000;
      ctx.fillStyle = "rgba(255,255,255,0.40)";
      ctx.font = "700 11px Inter, system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      let lastKey = "";
      let lastLabelX = -Infinity;
      displayed.forEach((c, i) => {
        const d = new Date(c.t);
        let key = "";
        let label = "";
        if (spanDays > 365) {
          const y = d.getUTCFullYear();
          if (y % 2 !== 0) return;
          key = String(y);
          label = key;
        } else if (spanDays > 30) {
          key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
          label = `${d
            .toLocaleString("en-US", { month: "short", timeZone: "UTC" })
            .replace(".", "")} ${String(d.getUTCFullYear()).slice(2)}`;
        } else {
          key = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
          label = `${d.getUTCDate()} ${d
            .toLocaleString("en-US", { month: "short", timeZone: "UTC" })
            .replace(".", "")}`;
        }
        if (key === lastKey) return;
        lastKey = key;
        const x = toX(i);
        if (x - lastLabelX < 48) return;
        lastLabelX = x;
        ctx.fillText(label, x, plotH + 4);
      });
      if (mode === "line") {
        // Pura línea de cierres, en el azul exacto de la rayita sobre
        // la bolita de comparison: rgba(30,100,160,0.80).
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        // Estela: degradado azul bajo la línea, desvaneciéndose hacia
        // abajo, mismo azul de comparison (nada rojo/verde).
        const grad = ctx.createLinearGradient(0, 0, 0, plotH);
        grad.addColorStop(0, "rgba(30,100,160,0.28)");
        grad.addColorStop(1, "rgba(30,100,160,0.00)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        displayed.forEach((c, i) => {
          const x = toX(i);
          const y = toY(c.c);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.lineTo(toX(displayed.length - 1), plotH);
        ctx.lineTo(toX(0), plotH);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(30,100,160,1)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        displayed.forEach((c, i) => {
          const x = toX(i);
          const y = toY(c.c);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        // Puntito vivo al final: pulso que revienta cada ~1,2 s, como
        // en el video de referencia.
        const lp = displayed[displayed.length - 1];
        const lx = toX(displayed.length - 1);
        const ly = toY(lp.c);
        // Halo sutil que nace del puntito, crece y explota cada 1 s.
        const phase = (Date.now() % 1000) / 1000;
        const ease = 1 - Math.pow(1 - phase, 2);
        ctx.fillStyle = `rgba(30,100,160,${0.35 * (1 - phase)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, 3 + 9 * ease, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(30,100,160,1)";
        ctx.beginPath();
        ctx.arc(lx, ly, 3 + 0.6 * Math.sin(phase * Math.PI), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.arc(lx, ly, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const slot = plotW / slots;
      const bodyW = Math.max(2, Math.min(10, slot * 0.6));
      if (mode === "candles") displayed.forEach((c, i) => {
        const x = toX(i);
        const up = c.c >= c.o;
        const col = up ? CANDLE_UP : CANDLE_DOWN;
        const yO = toY(c.o);
        const yC = toY(c.c);
        const top = Math.min(yO, yC);
        const h = Math.max(1.5, Math.abs(yC - yO));
        ctx.fillStyle = col;
        ctx.fillRect(x - bodyW / 2, top, bodyW, h);
        // Mecha SIEMPRE después del cuerpo, de alto a bajo completo,
        // 2px del mismo color que el cuerpo. La mecha debe SOBRESALIR
        // del cuerpo por arriba y por abajo: si el alto-bajo real mide
        // poco en pantalla, se estira a 4px por encima del cuerpo y 4px
        // por debajo, para que TODAS las velas muestren su mecha, como
        // en el video. El mínimo anterior era de 4px en total, así que
        // en velas chicas la mecha quedaba escondida detrás del cuerpo.
        let yH = toY(c.h);
        let yL = toY(c.l);
        yH = Math.min(yH, top - 4);
        yL = Math.max(yL, top + h + 4);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();
      });
        // Números del eje ENCIMA de la gráfica, con fondito oscuro,
        // como en el video: la línea sobrepasa la zona de los números.
        ctx.save();
        ctx.font = "600 11px Inter, system-ui, -apple-system, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        yLabels.forEach(({ label, y }) => {
          ctx.fillStyle = "rgba(255,255,255,0.50)";
          ctx.fillText(label, 6, y);
        });
        ctx.restore();
      // línea punteada en el último precio del tramo visible
      const last = displayed[displayed.length - 1];
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 0.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(leftPad, toY(last.c));
      ctx.lineTo(cW, toY(last.c));
      ctx.stroke();
      ctx.restore();
      // Crosshair de un dedo (o mouse): línea vertical en la vela más
      // cercana + cajita con O/H/L/C, cambio y fecha, como en el video.
      // La cajita va arriba y se voltea a la izquierda si no cabe a la
      // derecha; al soltar el dedo desaparece (crossFrac = null).
      if (crossFrac !== null && displayed.length > 0) {
        const idx = Math.max(
          0,
          Math.min(
            displayed.length - 1,
            Math.floor(crossFrac * slots),
          ),
        );
        const c = displayed[idx];
        const cx = toX(idx);
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, 4);
        ctx.lineTo(cx, plotH);
        ctx.stroke();
        const up = c.c >= c.o;
        const col = up ? CANDLE_UP : CANDLE_DOWN;
        const chAbs = c.c - c.o;
        const chPct = c.o !== 0 ? (chAbs / c.o) * 100 : 0;
        // Fechas en UTC: las velas son medianoche UTC y en hora local
        // (México) la etiqueta salía un día atrás de los valores. Si la
        // barra es un agregado de varios días, se muestra el rango
        // completo en vez de venderla como la vela de un solo día.
        const fmtDateUTC = (t: number) => {
          const d = new Date(t);
          return `${d.getUTCDate()} ${d
            .toLocaleString("en-US", { month: "short", timeZone: "UTC" })
            .replace(".", "")} ${d.getUTCFullYear()}`;
        };
        const intraday =
          displayed.length > 1 &&
          displayed[1].t - displayed[0].t < 86400000;
        const fmtTimeUTC = (t: number) => {
          const d = new Date(t);
          return `${String(d.getUTCHours()).padStart(2, "0")}:${String(
            d.getUTCMinutes(),
          ).padStart(2, "0")} UTC`;
        };
        const dateStr =
          c.t0 !== undefined && c.t0 !== c.t
            ? `${fmtDateUTC(c.t0)} – ${fmtDateUTC(c.t)}`
            : intraday
              ? `${fmtDateUTC(c.t)} ${fmtTimeUTC(c.t)}`
              : fmtDateUTC(c.t);
        if (mode === "line") {
          ctx.fillStyle = "rgba(90,170,230,0.95)";
          ctx.beginPath();
          ctx.arc(cx, toY(c.c), 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.85)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.font = "700 12px Inter, system-ui, -apple-system, sans-serif";
        const isLine = mode === "line";
        const line1a = isLine ? fmtPhoto(c.c) : `O ${fmtPhoto(c.o)}`;
        const line1b = isLine ? "" : `H ${fmtPhoto(c.h)}`;
        const line2a = isLine ? "" : `L ${fmtPhoto(c.l)}`;
        const line2b = isLine ? "" : `C ${fmtPhoto(c.c)}`;
        const line3 = `${chAbs >= 0 ? "+" : ""}${fmtAbsChange(chAbs, c.c)} ${chPct >= 0 ? "+" : ""}${chPct.toFixed(2).replace(".", ",")}%`;
        const boxW =
          Math.max(
            ctx.measureText(`${line1a}   ${line1b}`).width,
            ctx.measureText(`${line2a}   ${line2b}`).width,
            ctx.measureText(line3).width,
            ctx.measureText(dateStr).width,
          ) + 20;
        const boxH = isLine ? 72 : 86;
        let bx = cx + 10;
        if (bx + boxW > cW) bx = cx - 10 - boxW;
        if (bx < leftPad) bx = leftPad;
        const by = 8;
        ctx.fillStyle = "rgba(10,10,10,0.92)";
        ctx.strokeStyle = "rgba(255,255,255,0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect(bx, by, boxW, boxH, 8);
        } else {
          ctx.rect(bx, by, boxW, boxH);
        }
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = isLine ? "rgba(30,100,160,0.95)" : col;
        ctx.fillText(line1a, bx + 10, by + 8);
        ctx.fillText(
          line1b,
          bx + 10 + ctx.measureText(line1a).width + 14,
          by + 8,
        );
        ctx.fillText(line2a, bx + 10, by + 28);
        ctx.fillText(
          line2b,
          bx + 10 + ctx.measureText(line2a).width + 14,
          by + 28,
        );
        ctx.fillText(line3, bx + 10, by + (isLine ? 28 : 48));
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.font = "600 11px Inter, system-ui, -apple-system, sans-serif";
        ctx.fillText(dateStr, bx + 10, by + (isLine ? 48 : 66));
        ctx.restore();
      }
    };
    draw();
    // En modo línea el puntito vivo pulsa: repintado continuo.
    let pulseRaf = 0;
    if (mode === "line") {
      const loop = () => {
        draw();
        pulseRaf = requestAnimationFrame(loop);
      };
      pulseRaf = requestAnimationFrame(loop);
    }
    // Garantía de repintado: si el primer dibujo corrió antes de que el
    // layout o la fuente Inter estuvieran listos, la gráfica se vuelve a
    // dibujar en el siguiente frame y cuando las fuentes cargan, para que
    // las etiquetas del eje Y no se queden sin pintar.
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (!cancelled) draw();
    });
    const fontsReady = (document as any).fonts?.ready;
    if (fontsReady) {
      fontsReady.then(() => {
        if (!cancelled) draw();
      });
    }
    window.addEventListener("resize", draw);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(pulseRaf);
      window.removeEventListener("resize", draw);
    };
  }, [displayed, crossFrac, mode]);

  // Gestos de la gráfica, como en el video del usuario:
  // - UN dedo: se desambigua por dirección. Al tocar aparece el
  //   crosshair (línea + cajita O/H/L/C). Si el dedo se mueve sobre
  //   todo HORIZONTAL, sigue siendo crosshair y la gráfica no se
  //   mueve ni hace zoom ni pan. Si se mueve sobre todo VERTICAL,
  //   es el SCROLL de la hoja: se apaga el crosshair y el gesto pasa
  //   al navegador para deslizar la información de abajo (Key
  //   Statistics, Technical Data). Al soltar, el crosshair desaparece.
  // - DOS dedos: pinch-to-zoom. El punto medio entre los dedos queda
  //   fijo como centro del zoom: al abrir los dedos se ven menos velas,
  //   más anchas; al cerrarlos, más velas, más angostas. Al poner el
  //   segundo dedo se cancela el crosshair; al soltar uno no se queda
  //   pegado. En escritorio el mouse mueve el crosshair, la rueda es
  //   zoom y el doble clic resetea el zoom.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fracAt = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      return Math.max(
        0,
        Math.min(
          1,
          mode === "line"
            ? (clientX - rect.left) / Math.max(1, rect.width - 10)
            : (clientX - rect.left) / Math.max(1, rect.width),
        ),
      );
    };
    const zoomAt = (frac: number, factor: number) => {
      if (mode === "line") return;
      const total = candles.length;
      if (total < 2 || factor <= 0) return;
      const cur = viewRef.current ?? { start: 0, count: total };
      const anchor = cur.start + frac * cur.count;
      const next = clampCandleView(
        anchor - frac * (cur.count / factor),
        cur.count / factor,
        total,
      );
      viewRef.current = next;
      setView(next);
    };
    const active = new Map<number, { x: number; y: number }>();
    let pinch: {
      dist: number;
      view: { start: number; count: number };
    } | null = null;
    const track = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        active.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
    };
    // Gesto de un dedo, desambiguado por dirección: hasta mover ~8px
    // no se decide. Horizontal = crosshair, vertical = scroll de la
    // hoja (se apaga el crosshair y no se hace preventDefault para que
    // el navegador deslice la información de abajo).
    let gesture: "undecided" | "crosshair" | "pan" | "scroll" | "pinch" | null =
      null;
    let startPt: { x: number; y: number } | null = null;
    let panView: { start: number; count: number } | null = null;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    const onTouchStart = (e: TouchEvent) => {
      track(e);
      if (active.size === 1) {
        // Un dedo: crosshair en la vela más cercana, sin mover nada.
        // Si el dedo luego se va en vertical, el gesto pasa a scroll.
        const [t] = [...active.values()];
        gesture = "undecided";
        startPt = { x: t.x, y: t.y };
        if (mode === "candles") {
          // Igual que la Preview: sin datos al tocar/arrastrar;
          // solo al sostener quieto ~240 ms aparece el crosshair.
          crossRef.current = null;
          setCrossFrac(null);
          if (holdTimer) clearTimeout(holdTimer);
          holdTimer = setTimeout(() => {
            if (gesture === "undecided") {
              gesture = "crosshair";
              crossRef.current = fracAt(t.x);
              setCrossFrac(crossRef.current);
            }
          }, 240);
        } else {
          crossRef.current = fracAt(t.x);
          setCrossFrac(crossRef.current);
        }
      } else if (active.size === 2 && mode === "candles") {
        // Segundo dedo: se cancela el crosshair y entra el pinch.
        gesture = "pinch";
        startPt = null;
        crossRef.current = null;
        setCrossFrac(null);
        const [a, b] = [...active.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist > 0) {
          pinch = {
            dist,
            view: viewRef.current ?? { start: 0, count: candles.length },
          };
        }
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      track(e);
      if (active.size === 1) {
        const [t] = [...active.values()];
        if (gesture === "undecided" && startPt) {
          const dx = t.x - startPt.x;
          const dy = t.y - startPt.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) <= 8) return;
          if (holdTimer) clearTimeout(holdTimer);
          if (Math.abs(dy) > Math.abs(dx)) {
            // Vertical: es scroll de la hoja. Se apaga el crosshair
            // y NO se hace preventDefault: el gesto lo maneja el
            // navegador para deslizar la información de abajo.
            gesture = "scroll";
            crossRef.current = null;
            setCrossFrac(null);
            return;
          }
          if (mode === "candles") {
            gesture = "pan";
            panView = viewRef.current ?? { start: 0, count: candles.length };
            crossRef.current = null;
            setCrossFrac(null);
          } else {
            gesture = "crosshair";
          }
        }
        if (gesture === "scroll") return;
        if (gesture === "pan" && startPt && panView) {
          e.preventDefault();
          const rect = canvas.getBoundingClientRect();
          const dxFrac = (t.x - startPt.x) / Math.max(1, rect.width);
          const next = clampCandleView(
            panView.start - dxFrac * panView.count,
            panView.count,
            candles.length,
          );
          viewRef.current = next;
          setView(next);
          return;
        }
        // Horizontal (crosshair): la línea y la cajita siguen a la
        // vela más cercana. preventDefault solo aquí, para que el
        // navegador no haga pan horizontal mientras se arrastra.
        e.preventDefault();
        crossRef.current = fracAt(t.x);
        setCrossFrac(crossRef.current);
        return;
      }
      if (active.size === 2 && pinch) {
        // Solo con dos dedos: se cancela el zoom/scroll del navegador
        // para que el gesto lo maneje la gráfica.
        e.preventDefault();
        const [a, b] = [...active.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist <= 0 || pinch.dist <= 0) return;
        const frac = fracAt((a.x + b.x) / 2);
        const anchor = pinch.view.start + frac * pinch.view.count;
        const newCount = pinch.view.count / (dist / pinch.dist);
        const next = clampCandleView(
          anchor - frac * newCount,
          newCount,
          candles.length,
        );
        viewRef.current = next;
        setView(next);
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (holdTimer) clearTimeout(holdTimer);
      for (let i = 0; i < e.changedTouches.length; i++) {
        active.delete(e.changedTouches[i].identifier);
      }
      if (active.size < 2) pinch = null;
      if (active.size === 1) {
        // Queda un dedo tras el pinch: el gesto vuelve a estar sin
        // decidir, desde la posición de ese dedo.
        const [t] = [...active.values()];
        gesture = "undecided";
        startPt = { x: t.x, y: t.y };
      } else if (active.size === 0) {
        gesture = null;
        startPt = null;
        crossRef.current = null;
        setCrossFrac(null);
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      crossRef.current = fracAt(e.clientX);
      setCrossFrac(crossRef.current);
    };
    const onMouseLeave = () => {
      crossRef.current = null;
      setCrossFrac(null);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(fracAt(e.clientX), Math.exp(-e.deltaY * 0.0015));
    };
    const onDblClick = () => {
      viewRef.current = null;
      setView(null);
    };
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);
    canvas.addEventListener("touchcancel", onTouchEnd);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDblClick);
    return () => {
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
      canvas.removeEventListener("touchcancel", onTouchEnd);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDblClick);
    };
  }, [candles.length, mode]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
        // El canvas maneja su propio pinch y el crosshair horizontal,
        // pero el gesto vertical es el scroll de la hoja: "pan-y"
        // deja que el navegador deslice la información de abajo y
        // solo bloquea el pan horizontal (que lo maneja el crosshair).
        // Con "none" el navegador nunca recibía el scroll y la hoja
        // no se podía bajar con el dedo sobre la gráfica.
        touchAction: "pan-y",
      }}
    />
  );
}

// ─── Gráfica de tensión ───────────────────────────────────────────────────────
// El dibujo (drawScene, leyenda, barritas) es el original, sin tocar.
// Lo que cambió es LO QUE DIBUJA: Asset Value Relation dibuja el
// historial real del ratio, no un random walk; Relative Tension
// dibuja siempre una de las tres formas canónicas (plano / S / U),
// con el nivel calculado con datos reales. Ver buildTensionPoints /
// rollingStd / tensionLevel arriba.
function computeParams(
  topId: string,
  botId: string,
  rates: Record<string, number>,
) {
  if (topId === botId) {
    return { topBias: 0.012, botBias: -0.012 };
  }
  // valor en USD de cada activo (posición media real de cada curva)
  const vTop = FOREX_IDS.has(topId) ? 1 / rates[topId] : (rates[topId] ?? 1);
  const vBot = FOREX_IDS.has(botId) ? 1 / rates[botId] : (rates[botId] ?? 1);
  const total = vTop + vBot;
  const shareTop = vTop / total;
  const shareBot = vBot / total;
  const maxDisp = 0.2;
  const minDisp = 0.04;
  const topBias = minDisp + (1 - shareTop) * maxDisp;
  const botBias = -(minDisp + (1 - shareBot) * maxDisp);
  return { topBias, botBias };
}

function TensionChart({
  topId,
  bottomId,
  rates,
  candles,
  livePrice,
  onOpenCandles,
}: {
  topId: string;
  bottomId: string;
  rates: Record<string, number>;
  // Velas diarias reales 1A del par (las mismas de la hoja): la curva
  // dibuja su historial, no un random walk.
  candles: Candle[];
  livePrice: number | null;
  // Solo abre la hoja de velas.
  onOpenCandles?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Lo que se está dibujando AHORA (puede ir a mitad de la liga).
  const dataRef = useRef<any>(null);
  // Fase continua en frame-equivalentes (60/s), avanzada con el dt
  // real de cada tick: la ondulación, el flujo y el pulso heredan la
  // fase sin brinco al cambiar de par y corren igual a 60 o 120 Hz.
  const phaseRef = useRef(0);
  const lastTickRef = useRef(0);
  const animRef = useRef<number>(0);
  const loopIdRef = useRef(0);
  const hoverRef = useRef<any>(null);
  const transRef = useRef<any>({ active: false });

  // Puntos reales de la curva: historial del ratio + bias en vivo.
  const points = useMemo(() => {
    const p = computeParams(topId, bottomId, rates);
    return {
      ...p,
      ...buildTensionPoints(candles, livePrice, p.topBias, p.botBias),
    };
  }, [topId, bottomId, rates, candles, livePrice]);
  const pointsRef = useRef(points);
  pointsRef.current = points;

  // Liga: arranca desde la foto de lo que se está dibujando (aunque
  // la liga anterior no haya terminado) hacia el objetivo verdadero,
  // con el reloj completo de 600 ms. Sin RAF propio: la avanza el
  // tick de dibujo, así ningún bucle viejo sigue dibujando fantasmas
  // tras toques rápidos.
  function startLiga(to: any) {
    if (!dataRef.current) {
      dataRef.current = to;
      return;
    }
    transRef.current = {
      active: true,
      from: dataRef.current,
      to,
      start: performance.now(),
    };
  }

  // Al cambiar de par, UNA sola liga: arriba el objetivo verdadero
  // son los biases del par nuevo y se conocen al instante (rates en
  // vivo), así que la transformación arranca al tocar y no espera
  // historial. El tick en vivo no reinicia nada.
  useEffect(() => {
    startLiga(pointsRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topId, bottomId]);

  // Llegó el historial o tickó el precio: los biases no dependen del
  // historial, así que NO hay segunda liga ni destino intermedio con
  // velas del par anterior. Solo si el objetivo cambió de verdad a
  // mitad de liga (tick de rates) se re-apunta, reiniciando el reloj
  // desde donde va la curva; si no, se actualizan los puntos y ya.
  useEffect(() => {
    const tr = transRef.current;
    if (tr.active) {
      if (
        Math.abs(points.topBias - tr.to.topBias) > 1e-9 ||
        Math.abs(points.botBias - tr.to.botBias) > 1e-9
      ) {
        startLiga(points);
      } else {
        tr.to = points;
      }
    } else {
      dataRef.current = points;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = canvas.offsetHeight * dpr;
    ctx.scale(dpr, dpr);
    if (!dataRef.current) dataRef.current = pointsRef.current;

    function drawScene(
      ctx: CanvasRenderingContext2D,
      cW: number,
      cH: number,
      d: any,
      alpha: number,
    ) {
      const n = d.top.length;
      const mid = cH * 0.5;
      const sc = cH * 0.9;
      const toX = (i: number) => (i / (n - 1)) * cW;
      const toY = (v: number) => mid - v * sc;
      // Líneas de corriente: rectas y fijas, solo su altura dice el
      // valor relativo (la punteada central es la referencia). Sin
      // ondulación ni movimiento brusco: el movimiento ya lo da
      // RELATIVE TENSION abajo. El flujo rápido va sobre las líneas.
      const waveAmp = 4 / sc;
      const topS = Array.from({ length: n }, (_, i) =>
        d.topBias + Math.sin(i * 0.08 + phaseRef.current * 0.045) * waveAmp,
      );
      const botS = Array.from({ length: n }, (_, i) =>
        d.botBias + Math.sin(i * 0.08 + phaseRef.current * 0.045 + 1.2) * waveAmp,
      );
      ctx.globalAlpha = alpha;

      // Cuadrícula extremadamente tenue, sin llegar a los bordes,
      // y cuadrado remarcado con el mismo punteado de la línea central.
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.020)";
      ctx.lineWidth = 0.5;
      for (let c = 1; c < 6; c++) {
        ctx.beginPath();
        ctx.moveTo((c / 6) * cW, 18);
        ctx.lineTo((c / 6) * cW, cH - 18);
        ctx.stroke();
      }
      for (let r = 1; r < 6; r++) {
        ctx.beginPath();
        ctx.moveTo(18, (r / 6) * cH);
        ctx.lineTo(cW - 18, (r / 6) * cH);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 0.6;
      ctx.setLineDash([4, 10]);
      ctx.strokeRect(0.5, 0.5, cW - 1, cH - 1);
      ctx.setLineDash([]);
      ctx.restore();

      // línea central
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 0.6;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(cW, mid);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // TOP — opacidad dinámica (campo magnético)
      const topDistNorm = Math.min(Math.abs(d.topBias) / 0.2, 1);
      const topOpacity = 0.3 + topDistNorm * 0.55;
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(topS[0]));
      for (let i = 1; i < n; i++) ctx.lineTo(toX(i), toY(topS[i]));
      ctx.strokeStyle = `rgba(200,200,200,${topOpacity})`;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = "round";
      ctx.stroke();

      // BOT — azul petróleo con fill
      const botDistNorm = Math.min(Math.abs(d.botBias) / 0.2, 1);
      const botOpacity = 0.55 + botDistNorm * 0.35;
      // Estela: sigue a comparison a donde se mueva. Si la azul va
      // abajo, la estela se despliega hacia abajo; si queda arriba,
      // hacia arriba. Nunca pegada al mismo lado ni desaparece.
      const botEdgeY = d.botBias < 0 ? cH : 0;
      const gBot = ctx.createLinearGradient(0, toY(d.botBias), 0, botEdgeY);
      gBot.addColorStop(0, `rgba(30,80,120,${botOpacity * 0.45})`);
      gBot.addColorStop(1, "rgba(30,80,120,0.00)");
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(botS[0]));
      for (let j = 1; j < n; j++) ctx.lineTo(toX(j), toY(botS[j]));
      ctx.lineTo(toX(n - 1), botEdgeY);
      ctx.lineTo(toX(0), botEdgeY);
      ctx.closePath();
      ctx.fillStyle = gBot;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(d.bot[0]));
      for (let j = 1; j < n; j++) ctx.lineTo(toX(j), toY(botS[j]));
      ctx.strokeStyle = `rgba(30,100,160,${botOpacity})`;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = "round";
      ctx.stroke();

      // Flujo de corriente vivo, fluido y limpio: estelas suaves
      // con degradado que corren sobre las rectas, sin cortes.
      ctx.save();
      ctx.lineCap = "round";
      const streak = (y: number, rgb: string, base: number, off: number) => {
        for (let k = 0; k < 5; k++) {
          const fx =
            cW - ((phaseRef.current * 4.5 + off + k * (cW / 5)) % (cW + 180)) + 90;
          const grad = ctx.createLinearGradient(fx - 90, y, fx + 90, y);
          grad.addColorStop(0, `rgba(${rgb},0)`);
          grad.addColorStop(0.5, `rgba(${rgb},${base})`);
          grad.addColorStop(1, `rgba(${rgb},0)`);
          ctx.beginPath();
          ctx.moveTo(fx - 90, y);
          ctx.lineTo(fx + 90, y);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      };
      streak(toY(d.topBias), "255,255,255", 0.25 + topOpacity * 0.35, 0);
      streak(toY(d.botBias), "90,170,230", 0.25 + botOpacity * 0.4, cW / 10);
      ctx.restore();

      // pulso
      const pulse = (Math.sin(phaseRef.current * 0.07) + 1) / 2;
      const lx = toX(n - 1);
      const ly = toY(topS[n - 1]);
      ctx.beginPath();
      ctx.arc(lx, ly, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200,200,200,${topOpacity})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, 4 + pulse * 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200,200,200,${0.07 - pulse * 0.06})`;
      ctx.fill();

      // hover
      if (hoverRef.current) {
        const hx = hoverRef.current.x;
        const hi = hoverRef.current.index;
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.07)";
        ctx.lineWidth = 0.75;
        ctx.setLineDash([2, 6]);
        ctx.beginPath();
        ctx.moveTo(hx, 0);
        ctx.lineTo(hx, cH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(hx, toY(topS[hi]), 2.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200,200,200,${topOpacity})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hx, toY(botS[hi]), 2.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(30,100,160,${botOpacity})`;
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    const loopId = ++loopIdRef.current;
    function tick(now: number = performance.now()) {
      // Bucle viejo (re-render por cambio de par): se apaga solo y
      // nunca vuelve a dibujar canvas fantasma.
      if (loopId !== loopIdRef.current) return;
      // Fase por dt real (clamp anti-salto tras pestaña dormida):
      // misma velocidad a 60 y 120 Hz, sin brinco al cambiar de par.
      const dtMs = Math.min(Math.max(now - lastTickRef.current, 0), 50);
      lastTickRef.current = now;
      phaseRef.current += dtMs / (1000 / 60);
      const c = canvasRef.current;
      if (!c) return;
      const cW = c.width / dpr;
      const cH = c.height / dpr;
      ctx.clearRect(0, 0, cW, cH);
      // Liga: UNA sola escena, interpolada de la forma anterior a la
      // verdadera. Al terminar, dataRef es exactamente el objetivo.
      if (transRef.current.active) {
        const tr = transRef.current;
        const t = Math.min((performance.now() - tr.start) / LIGA_MS, 1);
        if (t >= 1) {
          dataRef.current = tr.to;
          transRef.current = { active: false };
        } else {
          // Como el Preview: se interpolan solo los biases; la
          // ondulación y el brillo heredan la fase continua.
          const e = ligaEase(t);
          const f = tr.from;
          const to = tr.to;
          dataRef.current = {
            ...to,
            topBias: lerp(f.topBias, to.topBias, e),
            botBias: lerp(f.botBias, to.botBias, e),
          };
        }
      }
      if (dataRef.current) {
        drawScene(ctx, cW, cH, dataRef.current, 1);
      }
      // Barrita: abre la hoja de velas. Va arriba del panel (no abajo)
      // para que permanezca en el mismo lugar aunque la curva suba
      // y baje. Es el único cambio respecto al original en este panel.
      if (topId !== bottomId && onOpenCandles) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cW / 2 - 20, 10);
        ctx.lineTo(cW / 2 + 20, 10);
        ctx.strokeStyle = "rgba(255,255,255,0.18)";
        ctx.lineWidth = 3;
        ctx.lineCap = "butt";
        ctx.stroke();
        ctx.restore();
      }
      animRef.current = requestAnimationFrame(tick);
    }
    tick();
    return () => {
      loopIdRef.current++;
      cancelAnimationFrame(animRef.current);
    };
  }, [topId, bottomId]);

  function onMove(e: any) {
    const c = canvasRef.current;
    if (!c || !dataRef.current) return;
    const rect = c.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const x = cx - rect.left;
    const n = dataRef.current.top.length;
    hoverRef.current = {
      x,
      index: Math.max(
        0,
        Math.min(n - 1, Math.round((x / rect.width) * (n - 1))),
      ),
    };
  }

  return (
    <canvas
      ref={canvasRef}
      onMouseMove={onMove}
      onMouseLeave={() => {
        hoverRef.current = null;
      }}
      onTouchMove={onMove}
      onTouchEnd={() => {
        hoverRef.current = null;
      }}
      onClick={(e) => {
        if (topId === bottomId || !onOpenCandles) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (
          y <= 28 &&
          x >= rect.width / 2 - 28 &&
          x <= rect.width / 2 + 28
        ) {
          onOpenCandles();
        }
      }}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
        cursor: "crosshair",
      }}
    />
  );
}

function RelativeStrengthChart({
  topId,
  bottomId,
  candles,
  livePrice,
  ready,
}: {
  topId: string;
  bottomId: string;
  // Velas diarias reales 1A del par (las mismas de la hoja): la curva
  // dibuja la desviación real, no un seno.
  candles: Candle[];
  livePrice: number | null;
  // true solo cuando `candles` ya es el historial del par actual
  // (caché, precarga o fetch llegado): el nivel es el verdadero y la
  // liga puede arrancar. Mientras no, se mantiene la forma anterior.
  ready: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Nivel real del par (LOW / MEDIUM / HIGH). La FORMA que se dibuja
  // es siempre una de las tres canónicas de lo desplegado; solo el
  // nivel cambia con el mercado (ver drawShape abajo). Al cambiar de
  // par, los parámetros de la forma se interpolan tipo liga de un
  // nivel al otro: una sola curva, sin fundido encimado.
  type ShapeParams = {
    amp: number; // amplitud en px (se calcula con el alto del canvas)
    ampFrac: number; // amplitud como fracción del alto (MEDIUM/HIGH)
    freq: number;
    phaseRate: number;
    alpha: number;
    lw: number;
    streak: number; // 1 = estelas de LOW visibles, 0 = sin estelas
  };
  const dataRef = useRef<"LOW" | "MEDIUM" | "HIGH" | null>(null);
  const shownRef = useRef<ShapeParams | null>(null);
  // Fases continuas por dt real: sinePhase avanza con el phaseRate
  // interpolado de la forma que se dibuja (sin brinco cuando cambia
  // la frecuencia) y flowPhase mueve las estelas; ambas a la misma
  // velocidad a 60 o 120 Hz.
  const sinePhaseRef = useRef(0);
  const flowPhaseRef = useRef(0);
  const lastTickRef = useRef(0);
  // Liga pendiente de objetivo verdadero / primera forma asentada /
  // último objetivo lanzado: una sola liga por cambio de par.
  const pendingRef = useRef(false);
  const settledRef = useRef(false);
  const lastTargetRef = useRef<string | null>(null);
  const animRef = useRef<number>(0);
  const loopIdRef = useRef(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const transRef = useRef<{
    active: boolean;
    from?: ShapeParams | null;
    toLevel?: "LOW" | "MEDIUM" | "HIGH" | null;
    start?: number;
  }>({ active: false });

  // Nivel REAL del par + nada más. Desviación estándar rodante de 30
  // días de los retornos log diarios del ratio, últimos 30 días.
  // Nivel: HIGH ≥ 4 %, MEDIUM ≥ 1,5 %, si no LOW (criterio definido
  // para Lens, no una norma publicada). Sin historial suficiente:
  // LOW. La forma que se dibuja con ese nivel es siempre una de las
  // tres canónicas (plano / S / U), nunca una onda irregular.
  const tension = useMemo(() => {
    const closes = tensionCloses(candles, livePrice);
    const stds = rollingStd(closes, 30);
    const last = stds.length > 0 ? stds[stds.length - 1] : null;
    return { level: tensionLevel(last) };
  }, [candles, livePrice]);
  const tensionRef = useRef(tension);
  tensionRef.current = tension;

  useEffect(() => {
    if (topId === bottomId && panelOpen) {
      setPanelOpen(false);
    }
  }, [topId, bottomId, panelOpen]);

  // Liga: arranca desde la foto de la forma que se está dibujando
  // (aunque la liga anterior no haya terminado) hacia el nivel
  // verdadero, con el reloj completo de 600 ms. Sin RAF propio: la
  // avanza el tick, ningún bucle viejo dibuja fantasmas tras toques
  // rápidos.
  function startLiga(toLevel: "LOW" | "MEDIUM" | "HIGH") {
    if (!shownRef.current) {
      dataRef.current = toLevel;
      return;
    }
    transRef.current = {
      active: true,
      from: shownRef.current,
      toLevel,
      start: performance.now(),
    };
  }

  // UNA sola liga por cambio de par, directo al nivel verdadero:
  // - Objetivo aún no listo (historial del par nuevo en camino y sin
  //   precarga): NO se manda la curva a LOW ni se usa el nivel del
  //   par anterior como objetivo; se congela la foto actual y se
  //   espera. Con la precarga de favoritos esto casi nunca pasa.
  // - Objetivo listo: una liga completa desde donde va la curva. Si
  //   el nivel cambia a mitad (llegó el historial, tick), se
  //   re-apunta reiniciando el reloj desde la foto, sin snap final.
  // - Primera forma verdadera al entrar: asienta directo, sin liga
  //   desde un LOW de relleno.
  useEffect(() => {
    const targetKey = `${topId}/${bottomId}:${tension.level}`;
    if (!ready) {
      transRef.current = { active: false };
      pendingRef.current = true;
      return;
    }
    if (!shownRef.current || (!settledRef.current && !pendingRef.current)) {
      // Objetivo listo desde el primer render (precarga/caché): la
      // forma verdadera asienta directo, sin liga de relleno.
      dataRef.current = tension.level;
      settledRef.current = true;
      lastTargetRef.current = targetKey;
      pendingRef.current = false;
      return;
    }
    if (pendingRef.current || lastTargetRef.current !== targetKey) {
      // Hubo espera o cambió el objetivo: una sola liga completa
      // desde la foto congelada hasta el nivel verdadero.
      settledRef.current = true;
      lastTargetRef.current = targetKey;
      pendingRef.current = false;
      startLiga(tension.level);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topId, bottomId, ready, tension.level]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = canvas.offsetHeight * dpr;
    ctx.scale(dpr, dpr);
    if (!dataRef.current) dataRef.current = tensionRef.current.level;

    // Las TRES FORMAS CANÓNICAS de Luis, exactamente como en lo
    // desplegado (base 406d018): LOW = línea plana, MEDIUM = curva
    // en S, HIGH = curva en U. Mismos colores, grosores, amplitudes
    // y frecuencias. La forma NUNCA es otra cosa: lo único que
    // cambia con el mercado es EL NIVEL, calculado con datos reales.
    // La liga interpola ESTOS parámetros entre niveles: una sola
    // curva transformándose, nunca dos encimadas.
    function paramsFor(
      level: "LOW" | "MEDIUM" | "HIGH",
      cW: number,
      cH: number,
    ): ShapeParams {
      if (topId === bottomId) level = "LOW";
      if (level === "LOW")
        return {
          amp: 4,
          ampFrac: 0,
          freq: 8 / cW,
          phaseRate: 0.045,
          alpha: 0.85,
          lw: 1.5,
          streak: 1,
        };
      if (level === "MEDIUM")
        return {
          amp: cH * 0.18,
          ampFrac: 0.18,
          freq: 0.025,
          phaseRate: 0.03,
          alpha: 0.55,
          lw: 1.2,
          streak: 0,
        };
      return {
        amp: cH * 0.35,
        ampFrac: 0.35,
        freq: 0.04,
        phaseRate: 0.048,
        alpha: 0.55,
        lw: 1.2,
        streak: 0,
      };
    }

    function drawShape(
      ctx: CanvasRenderingContext2D,
      cW: number,
      cH: number,
      p: ShapeParams,
    ) {
      const yAt = (x: number) =>
        cH / 2 + Math.sin(x * p.freq + sinePhaseRef.current) * p.amp;
      ctx.beginPath();
      for (let x = 0; x <= cW; x++) {
        if (x === 0) ctx.moveTo(x, yAt(x));
        else ctx.lineTo(x, yAt(x));
      }
      ctx.strokeStyle = `rgba(200,200,200,${p.alpha})`;
      ctx.lineWidth = p.lw;
      ctx.lineJoin = "round";
      ctx.stroke();
      // Estelas de LOW: entran/salen con la liga (streak 0→1).
      if (p.streak > 0.01) {
        ctx.save();
        ctx.lineCap = "round";
        for (let k = 0; k < 5; k++) {
          const fx =
            cW - ((flowPhaseRef.current * 4.5 + k * (cW / 5)) % (cW + 180)) + 90;
          const grad = ctx.createLinearGradient(fx - 90, cH / 2, fx + 90, cH / 2);
          grad.addColorStop(0, "rgba(255,255,255,0)");
          grad.addColorStop(0.5, `rgba(255,255,255,${0.55 * p.streak})`);
          grad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.beginPath();
          ctx.moveTo(fx - 90, yAt(fx - 90));
          ctx.lineTo(fx + 90, yAt(fx + 90));
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function drawPanel(cW: number, cH: number) {
      const sectionW = cW / 3;
      const padding = 12;
      const graphTop = 0;
      const graphBottom = cH;
      const panelH = graphBottom - graphTop;
      const midY = graphTop + panelH * 0.38;
      const references = [
        { label: "LOW", amplitude: 0, frequency: 0 },
        { label: "MEDIUM", amplitude: cH * 0.09, frequency: 0.025 },
        { label: "HIGH", amplitude: cH * 0.175, frequency: 0.04 },
      ];

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, cW, graphBottom);
      ctx.clip();

      references.forEach((reference, index) => {
        const left = index * sectionW;
        const right = left + sectionW;
        const drawLeft = left + padding;
        const drawRight = right - padding;
        ctx.beginPath();

        if (reference.label === "LOW") {
          ctx.moveTo(drawLeft, midY);
          ctx.lineTo(drawRight, midY);
        } else {
          for (let x = drawLeft; x <= drawRight; x++) {
            const localX = x - drawLeft;
            const y =
              midY +
              Math.sin(
                (localX + flowPhaseRef.current * 1.2) * reference.frequency,
              ) *
                reference.amplitude;
            if (x === left) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        }

        ctx.strokeStyle = "rgba(200,200,200,0.55)";
        ctx.lineWidth = 1.2;
        ctx.lineJoin = "round";
        ctx.stroke();
      });

      ctx.restore();

      references.forEach((reference, index) => {
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.font = "8px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(
          reference.label,
          index * sectionW + sectionW / 2,
          graphTop + panelH * 0.74,
        );
      });

    }

    function drawHandle(cW: number, cH: number) {
      const handleWidth = 40;
      ctx.beginPath();
      ctx.moveTo(cW / 2 - handleWidth / 2, cH - 10);
      ctx.lineTo(cW / 2 + handleWidth / 2, cH - 10);
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 3;
      ctx.lineCap = "butt";
      ctx.stroke();
    }

    const loopId = ++loopIdRef.current;
    function tick(now: number = performance.now()) {
      // Bucle viejo: se apaga solo, nunca dibuja fantasmas.
      if (loopId !== loopIdRef.current) return;
      const dtFrames =
        Math.min(Math.max(now - lastTickRef.current, 0), 50) / (1000 / 60);
      lastTickRef.current = now;
      flowPhaseRef.current += dtFrames;
      const c = canvasRef.current;
      if (!c) return;
      const cW = c.width / dpr;
      const cH = c.height / dpr;
      ctx.clearRect(0, 0, cW, cH);

      // Cuadrícula extremadamente tenue sin llegar a los bordes y
      // cuadrado remarcado con el mismo punteado de arriba.
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.020)";
      ctx.lineWidth = 0.5;
      for (let c = 1; c < 6; c++) {
        ctx.beginPath();
        ctx.moveTo((c / 6) * cW, 18);
        ctx.lineTo((c / 6) * cW, cH - 18);
        ctx.stroke();
      }
      for (let r = 1; r < 6; r++) {
        ctx.beginPath();
        ctx.moveTo(18, (r / 6) * cH);
        ctx.lineTo(cW - 18, (r / 6) * cH);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 0.6;
      ctx.setLineDash([4, 10]);
      ctx.strokeRect(0.5, 0.5, cW - 1, cH - 1);
      ctx.setLineDash([]);
      ctx.restore();

      const showPanel = panelOpen && topId !== bottomId;
      if (showPanel) {
        drawPanel(cW, cH);
        drawHandle(cW, cH);
      } else {
        // Liga: UNA sola forma interpolada hacia el nivel verdadero.
        // Al terminar, shownRef es exactamente la forma canónica del
        // nivel real y dataRef ese nivel.
        if (transRef.current.active && transRef.current.toLevel) {
          const tr = transRef.current;
          const to = paramsFor(tr.toLevel!, cW, cH);
          const from = tr.from ?? to;
          const t = Math.min(
            (performance.now() - (tr.start ?? 0)) / LIGA_MS,
            1,
          );
          if (t >= 1) {
            shownRef.current = to;
            dataRef.current = tr.toLevel ?? dataRef.current;
            transRef.current = { active: false };
          } else {
            const e = ligaEase(t);
            shownRef.current = {
              amp: lerp(from.amp, to.amp, e),
              ampFrac: lerp(from.ampFrac, to.ampFrac, e),
              freq: lerp(from.freq, to.freq, e),
              phaseRate: lerp(from.phaseRate, to.phaseRate, e),
              alpha: lerp(from.alpha, to.alpha, e),
              lw: lerp(from.lw, to.lw, e),
              streak: Math.max(0, Math.min(1, lerp(from.streak, to.streak, e))),
            };
          }
        } else if (
          dataRef.current &&
          (!pendingRef.current || !shownRef.current)
        ) {
          // Sin foto previa (primera entrada esperando historial) se
          // dibuja el nivel inicial; con foto, se congela tal cual.
          shownRef.current = paramsFor(dataRef.current, cW, cH);
        }
        // Mientras el objetivo verdadero no esté listo, shownRef es
        // la foto congelada: ni LOW de relleno ni forma del par
        // anterior recalculada como si fuera el nuevo.
        if (shownRef.current) {
          sinePhaseRef.current += dtFrames * shownRef.current.phaseRate;
          drawShape(ctx, cW, cH, shownRef.current);
        }

        if (topId !== bottomId) {
          drawHandle(cW, cH);
        }
      }

      animRef.current = requestAnimationFrame(tick);
    }

    tick();
    return () => {
      loopIdRef.current++;
      cancelAnimationFrame(animRef.current);
    };
  }, [topId, bottomId, panelOpen]);

  return (
    <canvas
      ref={canvasRef}
      onClick={(event) => {
        if (topId === bottomId) {
          setPanelOpen(false);
          return;
        }

        const rect = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        if (panelOpen) {
          const hc = rect.width / 2;
          if (y >= rect.height - 28 && x >= hc - 28 && x <= hc + 28) {
            setPanelOpen(false);
          }
          return;
        }

        const handleCenter = rect.width / 2;
        if (
          y >= rect.height - 28 &&
          x >= handleCenter - 28 &&
          x <= handleCenter + 28
        ) {
          setPanelOpen(true);
        }
      }}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
      }}
    />
  );
}

// ─── Asset icon ───────────────────────────────────────────────────────────────
function AssetIcon({ asset, size = 18 }: { asset: any; size?: number }) {
  if (!asset) return null;
  if (asset.symbol)
    return (
      <span
        style={{
          fontSize: size * 0.8,
          color: asset.color || "#fff",
          lineHeight: 1,
        }}
      >
        {asset.symbol}
      </span>
    );
  return <span style={{ fontSize: size, lineHeight: 1 }}>{asset.flag}</span>;
}

// ─── Currency Pill ────────────────────────────────────────────────────────────
// Single-line pill (icon + asset name + ▾), exactly as before: the
// "reference" / "comparison" words are NOT inside the pill — they sit
// straddling its bottom border (see the TENSION header).
function CurrencyPill({
  asset,
  onClick,
}: {
  asset: any;
  onClick: () => void;
}) {
  return (
    <button
      className="lens-pill"
      onClick={onClick}
      style={{
        display: "inline-flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        // Ancho fijo: la bolita no cambia de tamaño según el activo
        // (CU de 2 letras o DOGE/AVAX de 4), así la bolita del medio
        // que cambia la referencia nunca se mueve.
        width: 96,
        flex: "none",
        boxSizing: "border-box",
        gap: 6,
        background: "rgba(255,255,255,0.05)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 20,
        padding: "6px 12px",
        cursor: "pointer",
        color: "#fff",
        fontFamily: "monospace",
        fontSize: 11,
        letterSpacing: "0.1em",
      }}
    >
      <span
        key={asset.id}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          // Etiqueta limpia al cambiar de activo: fundido corto de la
          // nueva, sin letras de la anterior encimadas.
          animation: "pillFade 0.22s ease",
        }}
      >
        <AssetIcon asset={asset} size={15} />
        <span style={{ opacity: 0.78 }}>{asset.label}</span>
        <span style={{ opacity: 0.22, fontSize: 9 }}>▾</span>
      </span>
    </button>
  );
}

// ─── Favorites bar (Parche 36: bolitas que respiran) ─────────────────────────
// Ningún ícono cortado nunca (Luis, 2026-12-14): con pocos
// favoritos las bolitas arrancan un poquito más grandes en UNA
// sola fila (hasta 56px con 3–5 favoritos); conforme se agregan
// y ocupan el ancho de la pantalla de lado a lado se van
// haciendo más chiquitos para seguir cabiendo en una fila; la
// segunda fila solo se crea cuando cada bolita bajaría de 37px
// (calcado del Preview aprobado), repartiendo parejo y centrado.
// La cruz (+) cuenta como una bolita más y lleva el mismo
// tamaño. El ancho se mide del contenedor real, así al girar el
// teléfono o cambiar el ancho se recalcula solo.
function favoritesTrayLayout(count: number, width: number) {
  const gap = 4;
  const avail = Math.max(0, width);
  const oneRowSize = Math.min(
    56,
    Math.floor((avail - gap * (count - 1)) / count),
  );
  if (oneRowSize >= 37) {
    return { rows: 1, perRow: count, size: oneRowSize, gap };
  }
  const perRow = Math.ceil(count / 2);
  const size = Math.min(
    48,
    Math.floor((avail - gap * (perRow - 1)) / perRow),
  );
  return { rows: 2, perRow, size, gap };
}

function FavoritesBar({
  favorites,
  selected,
  onSelect,
  onOpenCatalog,
}: {
  favorites: string[];
  selected: string;
  onSelect: (id: string) => void;
  onOpenCatalog: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() =>
    typeof window === "undefined"
      ? 370
      : Math.min(460, Math.max(0, window.innerWidth - 20)),
  );
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const count = favorites.length + 1; // favoritos + la cruz
  const { rows, perRow, size, gap } = favoritesTrayLayout(count, width);
  const iconSize = Math.max(11, Math.round(size * 0.4));
  const labelSize = Math.max(6, Math.round(size * 0.17 * 10) / 10);
  const radius = Math.max(8, Math.round(size * 0.27));
  const items: (string | null)[] = [...favorites, null]; // null = cruz
  const rowItems: (string | null)[][] = [];
  for (let i = 0; i < items.length; i += perRow) {
    rowItems.push(items.slice(i, i + perRow));
  }

  return (
    <div
      ref={wrapRef}
      data-tray-rows={rows}
      style={{
        display: "flex",
        flexDirection: "column",
        gap,
        alignItems: "center",
        width: "100%",
      }}
    >
      {rowItems.map((row, rowIndex) => (
        <div
          key={rowIndex}
          style={{
            display: "flex",
            gap,
            justifyContent: "center",
            alignItems: "center",
            maxWidth: "100%",
          }}
        >
          {row.map((id) => {
            if (id === null) {
              return (
                <button
                  key="__add"
                  className="lens-fav-add"
                  onClick={onOpenCatalog}
                  aria-label="add favorite"
                  style={{
                    width: size,
                    height: size,
                    borderRadius: radius,
                    background: "rgba(255,255,255,0.02)",
                    border: "1px dashed rgba(255,255,255,0.12)",
                    cursor: "pointer",
                    color: "rgba(255,255,255,0.34)",
                    fontSize: Math.round(size * 0.45),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transition: "all 0.18s",
                    flex: "none",
                    padding: 0,
                  }}
                >
                  +
                </button>
              );
            }
            const asset = getAsset(id);
            const active = id === selected;
            return (
              <button
                key={id}
                className={active ? "lens-fav-btn active" : "lens-fav-btn"}
                onClick={() => onSelect(id)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: size >= 44 ? 3 : 2,
                  background: active
                    ? "rgba(255,255,255,0.07)"
                    : "rgba(255,255,255,0.03)",
                  border: active
                    ? "1px solid rgba(255,255,255,0.18)"
                    : "1px solid rgba(255,255,255,0.07)",
                  borderRadius: radius,
                  padding: 0,
                  cursor: "pointer",
                  width: size,
                  height: size,
                  flex: "none",
                  overflow: "hidden",
                  transition: "all 0.18s",
                }}
              >
                <AssetIcon asset={asset} size={iconSize} />
                <span
                  style={{
                    fontFamily: "monospace",
                    fontSize: labelSize,
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                    color: active
                      ? "rgba(255,255,255,0.78)"
                      : "rgba(255,255,255,0.38)",
                    letterSpacing: size >= 44 ? "0.06em" : "0.02em",
                  }}
                >
                  {asset.label}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ─── Catalog sheet (Parche 35: UN solo menú) ──────────────────────────────────
// Consistencia (Luis, 2026-12-14), calcada del Preview: picar
// cualquiera de las dos burbujitas (reference o comparison, en MAIN
// y en TENSION) abre EXACTAMENTE esta misma hoja que la bolita de
// la cruz (+) de la bandeja inferior — mismo buscador, mismas
// categorías All/Currencies/Crypto/Commodities con solo el
// cuadradito de vidrio en el seleccionado, misma lista y mismo
// material. El menú corto «COMPARE WITH» de solo favoritos ya no
// existe. La única diferencia es interna: si se abrió desde una
// burbujita (onPick), tocar un activo lo asigna a ese lado y cierra
// con la liga, sin tocar favoritos; si se abrió desde la cruz,
// marca favoritos como siempre. Abre en «All» con todos los
// activos. La hoja se monta una sola vez al abrir; al cambiar de
// categoría o buscar solo se sustituye la lista en el sitio (React
// no re-anima la subida), así ningún texto anterior ni de la
// pantalla de atrás se encima (sin fantasmas).
const TABS = ["All", ...Object.keys(CATALOG)];

function CatalogSheet({
  favorites,
  onToggle,
  onPick,
  onClose,
}: {
  favorites: string[];
  onToggle: (id: string) => void;
  // Solo cuando se abre desde una burbujita: asigna y cierra.
  onPick?: (id: string) => void;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState("All");
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Como el Preview: al cambiar de categoría o buscar, la lista
  // vuelve arriba en el sitio, sin re-montar la hoja.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [activeTab, query]);

  const isSearching = query.trim().length > 0;
  const filtered = isSearching
    ? ALL_ASSETS.filter(
        (a) =>
          a.label.toLowerCase().includes(query.toLowerCase()) ||
          a.name.toLowerCase().includes(query.toLowerCase()),
      )
    : activeTab === "All"
      ? ALL_ASSETS
      : CATALOG[activeTab];

  return (
    <>
      <div
        className="lens-scrim"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.65)",
          zIndex: 40,
        }}
      />
      <div
        className="lens-sheet"
        style={{
          position: "fixed",
          bottom: 0,
          left: "50%",
          transform: "translateX(-50%)",
          width: "100%",
          maxWidth: 480,
          background: "#0d0d0d",
          borderTop: "1px solid rgba(255,255,255,0.07)",
          borderRadius: "20px 20px 0 0",
          zIndex: 50,
          // Alto fijo (82dvh, como el Preview): la hoja conserva su
          // alto al cambiar de categoría o buscar; no se encoge ni
          // brinca con listas cortas (Commodities, pocos resultados).
          height: "82dvh",
          maxHeight: "82dvh",
          display: "flex",
          flexDirection: "column",
          animation: "slideUp 0.28s cubic-bezier(0.4,0,0.2,1)",
        }}
      >
        {/* handle */}
        <div
          className="lens-handle"
          style={{
            display: "flex",
            justifyContent: "center",
            padding: "12px 0 8px",
          }}
        >
          <div
            style={{
              width: 36,
              height: 3.5,
              borderRadius: 2,
              background: "rgba(255,255,255,0.14)",
            }}
          />
        </div>

        {/* search */}
        <div style={{ padding: "0 16px 12px" }}>
          <div
            className="lens-search-box"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.07)",
              borderRadius: 12,
              padding: "9px 12px",
            }}
          >
            <span style={{ fontSize: 13, opacity: 0.3 }}>⌕</span>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="search asset..."
              style={{
                flex: 1,
                background: "none",
                border: "none",
                outline: "none",
                color: "#fff",
                fontFamily: "monospace",
                fontSize: 12,
                letterSpacing: "0.08em",
              }}
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "rgba(255,255,255,0.3)",
                  fontSize: 13,
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* tabs: siempre visibles, también buscando (como el Preview);
            picar una categoría limpia la búsqueda y manda su lista */}
        <div
            className="lens-cat-tabs"
            style={{
              display: "flex",
              padding: "0 16px",
              gap: 4,
              marginBottom: 4,
              position: "relative",
            }}
          >
            <span
              className="lens-cat-pill"
              aria-hidden="true"
              style={
                {
                  "--cat-index": Math.max(0, TABS.indexOf(activeTab)),
                } as React.CSSProperties
              }
            />
            {TABS.map((tab) => (
              <button
                key={tab}
                className={
                  activeTab === tab ? "lens-cat-tab active" : "lens-cat-tab"
                }
                onClick={() => {
                  // El selector manda: cambiar de categoría limpia
                  // la búsqueda para que la lista sea la de esa
                  // categoría (como el Preview).
                  if (tab !== activeTab) {
                    setActiveTab(tab);
                    setQuery("");
                  }
                }}
                style={{
                  flex: 1,
                  padding: "7px 2px",
                  minHeight: 36,
                  background:
                    activeTab === tab
                      ? "rgba(255,255,255,0.06)"
                      : "transparent",
                  border:
                    activeTab === tab
                      ? "1px solid rgba(255,255,255,0.10)"
                      : "1px solid transparent",
                  borderRadius: 8,
                  cursor: "pointer",
                  color:
                    activeTab === tab
                      ? "rgba(255,255,255,0.85)"
                      : "rgba(255,255,255,0.28)",
                  fontFamily: "monospace",
                  fontSize: 9,
                  letterSpacing: "0.06em",
                  transition: "color 0.2s ease",
                }}
              >
                {tab}
              </button>
            ))}
          </div>

        {/* list */}
        <div ref={listRef} className="lens-cat-list" style={{ overflowY: "auto", flex: 1, padding: "4px 16px 36px", overscrollBehavior: "contain", touchAction: "pan-y", WebkitOverflowScrolling: "touch" }}>
          {filtered.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "32px 0",
                color: "rgba(255,255,255,0.18)",
                fontFamily: "monospace",
                fontSize: 11,
                letterSpacing: "0.1em",
              }}
            >
              no results
            </div>
          )}
          {filtered.map((asset: any) => {
            const active = favorites.includes(asset.id);
            return (
              <button
                key={asset.id}
                className="lens-cat-item"
                onClick={() =>
                  onPick ? onPick(asset.id) : onToggle(asset.id)
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  padding: "13px 2px",
                  background: "none",
                  border: "none",
                  borderBottom: "1px solid rgba(255,255,255,0.04)",
                  cursor: "pointer",
                  color: "#fff",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    className="lens-icon-disc"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.07)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <AssetIcon asset={asset} size={18} />
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: 12,
                        letterSpacing: "0.09em",
                      }}
                    >
                      {asset.label}
                    </div>
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: 9,
                        opacity: 0.28,
                        marginTop: 2,
                        letterSpacing: "0.06em",
                      }}
                    >
                      {asset.name}
                    </div>
                  </div>
                </div>
                <div
                  className={
                    active ? "lens-toggle-disc on" : "lens-toggle-disc"
                  }
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    background: active
                      ? "rgba(255,255,255,0.88)"
                      : "rgba(255,255,255,0.05)",
                    border: active
                      ? "none"
                      : "1px solid rgba(255,255,255,0.14)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    transition: "all 0.2s",
                  }}
                >
                  {active ? (
                    <span style={{ color: "#000", fontSize: 11 }}>✓</span>
                  ) : (
                    <span
                      style={{ color: "rgba(255,255,255,0.3)", fontSize: 16 }}
                    >
                      +
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────
// ─── Indicador LIVE con puntitos de carga (Parche 31) ────────────────────────
// Al abrir, bajo «lens» no va texto OFFLINE ni pelotita inicial: solo tres
// puntitos grises cayendo en ciclos mientras carga. Cuando el primer dato
// fresco conecta (live=true honesto), en la siguiente vuelta la tercera
// pelotita cambia a verde, se queda quieta en su línea, los grises se
// desvanecen por completo, la verde se desplaza a la izquierda en esa misma
// línea y deja escrito LIVE letra por letra, quedando el indicador normal.
// Si nunca conecta, los puntitos siguen; si live se apaga después de haber
// conectado, vuelve el OFFLINE normal. Solo transform/opacity (WAAPI,
// cancelando animaciones previas para que nada se encime sobre LIVE).
function LiveIndicator({ live }: { live: boolean }) {
  const [phase, setPhase] = useState<
    "loading" | "connecting" | "live" | "offline"
  >("loading");
  const [greenThird, setGreenThird] = useState(false);
  const phaseRef = useRef(phase);
  const everLiveRef = useRef(false);
  const finalScheduledRef = useRef(false);
  const cycleStartRef = useRef(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animsRef = useRef<Animation[]>([]);
  const dotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const letterRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const setPhaseBoth = (p: typeof phase) => {
    phaseRef.current = p;
    setPhase(p);
  };
  const at = (ms: number, fn: () => void) => {
    timersRef.current.push(setTimeout(fn, ms));
  };
  const stopTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
  };
  const stopAnims = () => {
    animsRef.current.forEach((a) => {
      try {
        a.cancel();
      } catch {
        /* ya terminó */
      }
    });
    animsRef.current = [];
  };
  const anim = (
    el: HTMLElement | null,
    frames: Keyframe[],
    opts: KeyframeAnimationOptions,
  ) => {
    if (!el) return;
    el.getAnimations().forEach((a) => a.cancel());
    const a = el.animate(frames, { fill: "forwards", ...opts });
    animsRef.current.push(a);
  };
  const FALL: Keyframe[] = [
    { opacity: 0, transform: "translateY(-7px) scale(0.7)", offset: 0 },
    { opacity: 1, transform: "translateY(1px) scale(1.15)", offset: 0.55 },
    { opacity: 1, transform: "translateY(-1.5px) scale(0.95)", offset: 0.74 },
    { opacity: 1, transform: "translateY(0) scale(1)", offset: 1 },
  ];
  const drop = (i: number) =>
    anim(dotRefs.current[i], FALL, {
      duration: 460,
      easing: "cubic-bezier(0.28,0.84,0.42,1)",
    });
  const runCycle = () => {
    cycleStartRef.current = Date.now();
    at(0, () => drop(0));
    at(340, () => drop(1));
    at(680, () => drop(2));
    at(1180, () =>
      dotRefs.current.forEach((d) =>
        anim(
          d,
          [
            { opacity: 1, transform: "translateY(0)" },
            { opacity: 0, transform: "translateY(-5px) scale(0.75)" },
          ],
          { duration: 340, easing: "cubic-bezier(0.42,0,1,1)" },
        ),
      ),
    );
  };
  const startCycles = () => {
    if (intervalRef.current) return;
    runCycle();
    intervalRef.current = setInterval(runCycle, 1500);
  };
  const runFinalCycle = () => {
    stopTimers();
    stopAnims();
    setGreenThird(false);
    dotRefs.current.forEach((d) => {
      if (d) {
        d.style.opacity = "0";
        d.style.transform = "translateY(-7px)";
      }
    });
    letterRefs.current.forEach((s) => {
      if (s) {
        s.style.opacity = "0";
        s.style.transform = "translateX(-2px)";
      }
    });
    at(0, () => drop(0));
    at(340, () => drop(1));
    at(680, () => drop(2));
    // Conectó: la tercera cambia a verde y se queda quieta, sin explotar.
    at(1250, () => setGreenThird(true));
    at(1750, () => {
      // Los grises se van por completo antes de que exista letra alguna.
      [0, 1].forEach((i) =>
        anim(
          dotRefs.current[i],
          [
            { opacity: 1, transform: "translateY(0)" },
            { opacity: 0, transform: "translateY(-3px) scale(0.8)" },
          ],
          { duration: 300, easing: "cubic-bezier(0,0,0.58,1)" },
        ),
      );
      // La verde se desplaza solo a la izquierda, en su misma línea, hasta
      // el lugar del puntito del indicador (crece de 3.5 a 5px al llegar).
      anim(
        dotRefs.current[2],
        [
          { opacity: 1, transform: "translateX(0) scale(1)" },
          { opacity: 1, transform: "translateX(-24px) scale(1.43)", offset: 0.85 },
          { opacity: 0, transform: "translateX(-24px) scale(1.43)", offset: 1 },
        ],
        { duration: 620, easing: "cubic-bezier(0.3,0.8,0.3,1)" },
      );
      letterRefs.current.forEach((s, i) =>
        at(340 + i * 140, () =>
          anim(
            s,
            [
              { opacity: 0, transform: "translateX(-2px)" },
              { opacity: 1, transform: "translateX(0)" },
            ],
            { duration: 220, easing: "cubic-bezier(0,0,0.58,1)" },
          ),
        ),
      );
    });
    at(2450, () => {
      finalScheduledRef.current = false;
      setPhaseBoth("live");
    });
  };

  useEffect(() => {
    if (live) {
      const wasEver = everLiveRef.current;
      everLiveRef.current = true;
      if (phaseRef.current === "loading" && !finalScheduledRef.current) {
        // Termina la vuelta en curso; la siguiente es la de conexión.
        finalScheduledRef.current = true;
        const elapsed = cycleStartRef.current
          ? (Date.now() - cycleStartRef.current) % 1500
          : 1500;
        at(1500 - elapsed, () => {
          setPhaseBoth("connecting");
          runFinalCycle();
        });
      } else if (phaseRef.current === "offline" || wasEver) {
        if (phaseRef.current !== "connecting") setPhaseBoth("live");
      }
    } else if (everLiveRef.current) {
      // Se apagó después de conectar: OFFLINE honesto, sin fingir LIVE.
      stopTimers();
      stopAnims();
      finalScheduledRef.current = false;
      setGreenThird(false);
      setPhaseBoth("offline");
    } else {
      setPhaseBoth("loading");
      startCycles();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  useEffect(
    () => () => {
      stopTimers();
      stopAnims();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (phase === "live" || phase === "offline") {
    const on = phase === "live";
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          marginTop: 5,
          width: 34,
          height: 10,
        }}
      >
        <div
          style={{
            width: 5,
            height: 5,
            borderRadius: "50%",
            background: on ? "#4ade80" : "#444",
            animation: on ? "breathe 2.5s ease-in-out infinite" : "none",
          }}
        />
        <span
          style={{
            fontSize: 7.5,
            letterSpacing: "0.18em",
            color: on ? "rgba(74,222,128,0.50)" : "rgba(255,255,255,0.15)",
          }}
        >
          {on ? "LIVE" : "OFFLINE"}
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        position: "relative",
        marginTop: 5,
        width: 34,
        height: 10,
      }}
    >
      {[4.75, 15.25, 25.75].map((left, i) => (
        <div
          key={i}
          ref={(el) => {
            dotRefs.current[i] = el;
          }}
          style={{
            position: "absolute",
            left,
            top: 3.25,
            width: 3.5,
            height: 3.5,
            borderRadius: "50%",
            opacity: 0,
            background:
              i === 2 && greenThird ? "#4ade80" : "rgba(255,255,255,0.35)",
            boxShadow:
              i === 2 && greenThird
                ? "0 0 7px rgba(74,222,128,0.95)"
                : "none",
            transition: "background 0.3s ease, box-shadow 0.3s ease",
            willChange: "transform, opacity",
          }}
        />
      ))}
      <span
        style={{
          position: "absolute",
          left: 11,
          top: 0,
          display: "flex",
          fontSize: 7.5,
          letterSpacing: "0.18em",
          color: "rgba(74,222,128,0.50)",
          lineHeight: "10px",
        }}
      >
        {["L", "I", "V", "E"].map((ch, i) => (
          <span
            key={ch}
            ref={(el) => {
              letterRefs.current[i] = el;
            }}
            style={{ opacity: 0, willChange: "transform, opacity" }}
          >
            {ch}
          </span>
        ))}
      </span>
    </div>
  );
}

export default function LensApp() {
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("lens_favorites") || "null") ||
        DEFAULT_FAVORITES
      );
    } catch {
      return DEFAULT_FAVORITES;
    }
  });

  // El par referencia/comparación vive en UN SOLO estado: el swap (⇅)
  // y la elección en el selector son una sola actualización, así que
  // nunca se renderiza un estado intermedio donde referencia ==
  // comparación (XAU-XAU con precio 1,0008, como se vio en el video).
  // Elegir en el selector el activo que ya está del otro lado
  // INTERCAMBIA los dos, nunca deja un par X-X.
  const [pair, setPair] = useState(() => ({
    top: getAsset(favorites[0]),
    bottom: getAsset(favorites[1] ?? favorites[0]),
  }));
  const topAsset = pair.top;
  const bottomAsset = pair.bottom;
  const [expanded, setExpanded] = useState(false);
  // MAIN/TENSION chicos (Parche 34): en reposo solo la etiqueta
  // insinuada y la rayita en la activa; la pastilla pequeña de vidrio
  // sale al presionar y se desvanece sola tras ~2,5 s en total
  // (1,9 s quieta + fundido de 0,55 s del CSS).
  const [revealedTab, setRevealedTab] = useState<string | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealTab = (label: string, fadeAfterMs: number | null) => {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    setRevealedTab(label);
    if (fadeAfterMs !== null) {
      revealTimerRef.current = setTimeout(
        () => setRevealedTab(null),
        fadeAfterMs,
      );
    }
  };
  const fadeTab = (delayMs: number) => {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    revealTimerRef.current = setTimeout(() => setRevealedTab(null), delayMs);
  };
  useEffect(
    () => () => {
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    },
    [],
  );
  const [mounted, setMounted] = useState(false);
  const [selectingFor, setSelectingFor] = useState<string | null>(null);
  const [showCatalog, setShowCatalog] = useState(false);
  const [rates, setRates] = useState<Record<string, number>>(INITIAL_RATES);
  const [live, setLive] = useState(false);
  // Hora del último fetch de precios exitoso (ISO, tal como la manda
  // la API en fetchedAt). Estado interno: registra la edad del dato
  // para el indicador LIVE; no se renderiza en la UI.
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  // Arranque con 1 unidad del activo superior: la MAIN nunca abre en
  // «0» con la conversión en rayita. El placeholder 0 y el «—»
  // honesto quedan solo para cuando el usuario borra todo a propósito.
  const [inputValue, setInputValue] = useState("1");
  // Qué cantidad manda en MAIN: la tecleada (inputValue, en el activo
  // de ese lado); la otra es el resultado. Tocar una cantidad la
  // selecciona. Arranca arriba, como siempre.
  const [activeSide, setActiveSide] = useState<"top" | "bottom">("top");
  // Velas: expansión de ASSET VALUE RELATION (ver sección TENSIÓN)
  const [candleOpen, setCandleOpen] = useState(false);
  // La hoja siempre abre en pura línea; el botón píldora cambia a velas.
  const [chartMode, setChartMode] = useState<"line" | "candles">("line");
  const [candleRange, setCandleRange] = useState<CandleRange>("All");
  const [candles, setCandles] = useState<Candle[]>([]);
  const [candleStatus, setCandleStatus] = useState<CandleStatus>("loading");
  const [candleRetry, setCandleRetry] = useState(0);
  // Datos clave y técnicos de la hoja: CoinGecko (market cap, volumen
  // 24h, ATH, supply) y velas diarias del par para los indicadores.
  const [cgData, setCgData] = useState<CgRow | undefined>(undefined);
  const [techCandles, setTechCandles] = useState<Candle[]>([]);
  // Par al que pertenece techCandles ya cargado (null = cargando):
  // las curvas de TENSION solo toman el nivel como verdadero cuando
  // la serie es del par actual; mientras tanto mantienen su forma.
  const [techKeyLoaded, setTechKeyLoaded] = useState<string | null>(null);
  const [showTechDetail, setShowTechDetail] = useState(false);
  // Serie completa para el cambio de "todo el tiempo", independiente del rango
  // Última serie cargada por par, para invertirla exacta al hacer swap (⇅)
  // sin volver a fetchear: la serie invertida es 1/x de la que ya se tiene.
  const lastCandleSeriesRef = useRef<{
    key: string;
    candles: Candle[];
  } | null>(null);
  // Caché de series de la hoja por par+rango: reabrir un par ya visto
  // es instantáneo (sin refetchear 10 años), y el prefetch al entrar
  // a TENSION la llena antes de que se toque la barrita.
  const candleCacheRef = useRef(new Map<string, Candle[]>());
  const lastTechSeriesRef = useRef<{
    key: string;
    candles: Candle[];
  } | null>(null);
  // Caché de la serie técnica 1A por par (con fecha, como la de la
  // hoja): al volver a un par ya visto, la liga de TENSION va directo
  // a su forma verdadera sin esperar el fetch ni pasar por LOW.
  const techCacheRef = useRef(new Map<string, Candle[]>());
  // Precargas de historial en curso, para no duplicar fetches.
  const techPrefetchRef = useRef(new Set<string>());

  const rawAmount = parseFloat(inputValue.replace(/,/g, "")) || 0;

  useEffect(() => {
    setTimeout(() => setMounted(true), 80);
  }, []);

  // Pantalla fija como app (Parche 36, Luis 2026-12-14): en MAIN y
  // TENSION la interfaz no se arrastra, no hace zoom de página ni
  // rebota — nada de juego atrás como en su video. El CSS fija
  // html/body/#root y aquí se cancela el gesto táctil de la página
  // (arrastre y pellizco de Safari, que ignora maximum-scale).
  // Exentas, con sus gestos propios intactos: la lista del
  // buscador (su scroll) y la hoja de velas/datos (pinch, pan y
  // crosshair internos y su scroll).
  useEffect(() => {
    const exempt = (target: EventTarget | null) =>
      target instanceof Element &&
      target.closest(".lens-cat-list, .lens-candle-sheet") !== null;
    const onTouchMove = (e: TouchEvent) => {
      if (!exempt(e.target)) e.preventDefault();
    };
    const onGesture = (e: Event) => {
      if (!exempt(e.target)) e.preventDefault();
    };
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("gesturestart", onGesture);
    document.addEventListener("gesturechange", onGesture);
    return () => {
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("gesturestart", onGesture);
      document.removeEventListener("gesturechange", onGesture);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("lens_favorites", JSON.stringify(favorites));
    } catch {}
  }, [favorites]);

  useEffect(() => {
    // LIVE honesto: el indicador solo se enciende con un fetch exitoso
    // y validado. Si la API falla, responde error o no trae los datos,
    // el indicador se apaga y los rates NO se tocan: lo que falte se
    // muestra como "—", nunca con un precio viejo.
    // Compatibilidad: la respuesta se lee de forma tolerante — un
    // campo extra de una versión nueva de la API se ignora, y si
    // falta un activo ese activo queda en NaN ("—"). LIVE solo se
    // enciende cuando el set de datos está COMPLETO (todos los rates
    // finitos): con un activo faltante el indicador queda en OFFLINE,
    // pero el resto sigue convirtiendo con sus precios reales y nada
    // se rompe. El contrato de la API y la URL no se tocan.
    async function fetchPrices() {
      try {
        const r = await fetchTimeout(API_URL, 10000);
        if (!r.ok) throw new Error(`LENS-API: HTTP ${r.status}`);
        const data = await r.json();
        if (
          !data ||
          typeof data !== "object" ||
          !data.prices ||
          typeof data.prices !== "object" ||
          !data.exchangeRates ||
          typeof data.exchangeRates !== "object"
        ) {
          throw new Error("LENS-API: respuesta sin prices/exchangeRates");
        }
        const nextRates = buildRates(data);
        setRates(nextRates);
        setFetchedAt(
          typeof data.fetchedAt === "string" ? data.fetchedAt : null,
        );
        // LIVE honesto: set completo de precios POSITIVOS y respuesta
        // FRESCA. fetchedAt es la hora en que la API armó la
        // respuesta (poll cada 30 s): si viene de hace más de 90 s,
        // es una respuesta vieja/cacheada y el LIVE se apaga en vez
        // de fingir tiempo real. Sin fetchedAt válido no hay LIVE.
        // (La hora de mercado por activo va en meta.asOf: en fin de
        // semana el oro marca el viernes y eso es correcto, no
        // afecta el LIVE.)
        const fetchedMs =
          typeof data.fetchedAt === "string"
            ? Date.parse(data.fetchedAt)
            : NaN;
        const fresh =
          Number.isFinite(fetchedMs) &&
          Date.now() - fetchedMs < 90_000 &&
          fetchedMs - Date.now() < 60_000;
        setLive(
          fresh &&
            Object.values(nextRates).every(
              (v) => Number.isFinite(v) && v > 0,
            ),
        );
      } catch (e) {
        console.error(e);
        setLive(false);
      }
    }
    fetchPrices();
    const interval = setInterval(fetchPrices, 30000);
    return () => clearInterval(interval);
  }, []);

  // Historial de velas: solo cuando la expansión está abierta en TENSIÓN.
  // rates no va en las dependencias a propósito: las velas históricas no se
  // recalculan cada 30 s cuando se refrescan los precios en vivo.
  useEffect(() => {
    if (!expanded || !candleOpen) return;
    // La clave lleva la fecha de hoy: una serie cacheada ayer trae
    // como última vela la de ayer, no la de hoy en formación. Con la
    // fecha en la clave, al día siguiente se refetchea.
    const todayKey = dateStr(new Date());
    const key = `${topAsset.id}/${bottomAsset.id}/${candleRange}/${todayKey}`;
    const prev = lastCandleSeriesRef.current;
    if (
      prev &&
      prev.key === `${bottomAsset.id}/${topAsset.id}/${candleRange}/${todayKey}` &&
      prev.candles.length > 0
    ) {
      // Par invertido con ⇅: la serie nueva es la inversa EXACTA de la
      // que ya se tiene (mismas fechas, 1/x). Sin refetch de 10 años,
      // sin "loading history…" eterno, sin escala rota de un fetch
      // distinto que discrepe.
      const inv = invertCandles(prev.candles);
      lastCandleSeriesRef.current = { key, candles: inv };
      candleCacheRef.current.set(key, inv);
      setCandles(inv);
      setCandleStatus("ok");
      return;
    }
    // Serie ya en caché (prefetch de TENSION o apertura anterior del
    // mismo par): abre al instante, sin "loading history…".
    const cached = candleCacheRef.current.get(key);
    if (cached && cached.length > 0) {
      lastCandleSeriesRef.current = { key, candles: cached };
      setCandles(cached);
      setCandleStatus("ok");
      return;
    }
    let cancelled = false;
    setCandleStatus("loading");
    setCandles([]);
    fetchCandles(topAsset.id, bottomAsset.id, candleRange, rates)
      .then((res) => {
        if (cancelled) return;
        setCandles(res.candles);
        setCandleStatus(res.status);
        lastCandleSeriesRef.current = { key, candles: res.candles };
        if (res.status === "ok" && res.candles.length > 0) {
          candleCacheRef.current.set(key, res.candles);
        }
      })
      .catch(() => {
        if (!cancelled) setCandleStatus("error");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, candleOpen, candleRange, topAsset.id, bottomAsset.id, candleRetry]);

  // Prefetch del historial All del par actual al entrar a TENSION: la
  // hoja suele abrirse segundos después, y con la serie ya en caché
  // abre al instante en vez de fetchear 10 años en ese momento. Solo
  // con precios en vivo (live): sin dato en vivo el ratio de pares
  // con oro se construiría con NaN y quedaría guardado en caché.
  // No muestra nada parcial: la serie completa entra a la caché y la
  // hoja la usa tal cual cuando se abre (la segunda línea "all time"
  // y los años se calculan de la serie completa, como siempre).
  useEffect(() => {
    if (!expanded || candleOpen || !live) return;
    // La clave lleva la fecha de hoy (ver la clave de la hoja): el
    // prefetch de ayer no debe servir la serie de ayer como si fuera
    // la de hoy.
    const key = `${topAsset.id}/${bottomAsset.id}/All/${dateStr(new Date())}`;
    if (candleCacheRef.current.has(key)) return;
    let cancelled = false;
    fetchCandles(topAsset.id, bottomAsset.id, "All", rates)
      .then((res) => {
        if (
          !cancelled &&
          res.status === "ok" &&
          res.candles.length > 0
        ) {
          candleCacheRef.current.set(key, res.candles);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, candleOpen, topAsset.id, bottomAsset.id, live]);

  // Datos clave y técnicos + serie de TENSION (1A): cuando TENSIÓN está
  // abierto. Las curvas de TENSION se dibujan con estas velas reales, así
  // que se cargan al abrir TENSIÓN, no solo al abrir la hoja de velas.
  useEffect(() => {
    if (!expanded) return;
    const techKey = `${topAsset.id}/${bottomAsset.id}`;
    const prevTech = lastTechSeriesRef.current;
    if (
      prevTech &&
      prevTech.key === `${bottomAsset.id}/${topAsset.id}` &&
      prevTech.candles.length > 0
    ) {
      const inv = invertCandles(prevTech.candles);
      lastTechSeriesRef.current = { key: techKey, candles: inv };
      techCacheRef.current.set(`${techKey}/${dateStr(new Date())}`, inv);
      setTechCandles(inv);
      setTechKeyLoaded(techKey);
      if (!CRYPTO_IDS.has(topAsset.id)) {
        setCgData(null);
        return;
      }
      // El nuevo activo de arriba es crypto: pedir CoinGecko y su
      // volumen diario real de Coinbase, igual que al entrar directo.
      // Sin esto la tabla quedaba vacía para siempre tras el swap.
      let cancelled = false;
      setCgData(undefined);
      fetchCoinGecko(topAsset.id)
        .then((d) => {
          if (!cancelled) setCgData(d);
        })
        .catch(() => {
          if (!cancelled) setCgData(null);
        });
      fetchUsdDailyOHLC(topAsset.id, 365)
        .then((rows) => {
          if (cancelled || !rows || rows.length === 0) return;
          const volByDate = new Map(
            rows
              .filter((c) => typeof c.v === "number")
              .map((c) => [dateStr(new Date(c.t)), c.v as number]),
          );
          if (volByDate.size === 0) return;
          const merged = inv.map((c) => {
            const v = volByDate.get(dateStr(new Date(c.t)));
            return v === undefined ? c : { ...c, v };
          });
          lastTechSeriesRef.current = { key: techKey, candles: merged };
          setTechCandles(merged);
          setTechKeyLoaded(techKey);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
    // Serie técnica ya en caché (par visto hoy, o su inverso exacto):
    // entra al instante y la liga va directo a la forma verdadera.
    const techCacheKey = `${techKey}/${dateStr(new Date())}`;
    const cachedTech =
      techCacheRef.current.get(techCacheKey) ??
      (() => {
        const invCached = techCacheRef.current.get(
          `${bottomAsset.id}/${topAsset.id}/${dateStr(new Date())}`,
        );
        return invCached && invCached.length > 0
          ? invertCandles(invCached)
          : undefined;
      })();
    if (cachedTech && cachedTech.length > 0) {
      techCacheRef.current.set(techCacheKey, cachedTech);
      lastTechSeriesRef.current = { key: techKey, candles: cachedTech };
      setTechCandles(cachedTech);
      setTechKeyLoaded(techKey);
      setShowTechDetail(false);
      if (!CRYPTO_IDS.has(topAsset.id)) {
        setCgData(null);
        return;
      }
      let cancelledCg = false;
      setCgData(undefined);
      fetchCoinGecko(topAsset.id)
        .then((d) => {
          if (!cancelledCg) setCgData(d);
        })
        .catch(() => {
          if (!cancelledCg) setCgData(null);
        });
      return () => {
        cancelledCg = true;
      };
    }
    let cancelled = false;
    setCgData(undefined);
    setTechCandles([]);
    setTechKeyLoaded(null);
    setShowTechDetail(false);
    if (CRYPTO_IDS.has(topAsset.id)) {
      fetchCoinGecko(topAsset.id)
        .then((d) => {
          if (!cancelled) setCgData(d);
        })
        .catch(() => {
          if (!cancelled) setCgData(null);
        });
    } else {
      setCgData(null);
    }
    // Velas diarias del par (1A) para indicadores y curvas de TENSION:
    // OHLC real (Coinbase en crypto, Yahoo en divisas).
    fetchCandles(topAsset.id, bottomAsset.id, "1A", rates)
      .then(async (res) => {
        if (cancelled) return;
        let candles = res.candles;
        // Crypto arriba sin volumen en la serie (ruta de cierres de
        // respaldo o crypto-crypto sin v): rescatar su volumen diario
        // real de Coinbase y fusionarlo por fecha, igual que al
        // invertir el par. Si no responde, queda "—" honesto.
        const vols = candles.filter((c) => typeof c.v === "number");
        if (CRYPTO_IDS.has(topAsset.id) && vols.length < 30) {
          const rows = await fetchUsdDailyOHLC(topAsset.id, 365).catch(
            () => null,
          );
          if (!cancelled && rows && rows.length > 0) {
            const volByDate = new Map(
              rows
                .filter((c) => typeof c.v === "number")
                .map((c) => [dateStr(new Date(c.t)), c.v as number]),
            );
            if (volByDate.size > 0) {
              candles = candles.map((c) => {
                const v = volByDate.get(dateStr(new Date(c.t)));
                return v === undefined ? c : { ...c, v };
              });
            }
          }
        }
        if (!cancelled) {
          setTechCandles(candles);
          // Cargado aunque venga vacío (sin historial real): el
          // objetivo verdadero es LOW y la liga va ahí una sola vez.
          setTechKeyLoaded(techKey);
          lastTechSeriesRef.current = { key: techKey, candles };
          if (candles.length > 0)
            techCacheRef.current.set(
              `${techKey}/${dateStr(new Date())}`,
              candles,
            );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, topAsset.id, bottomAsset.id]);

  // Precarga en segundo plano del historial técnico 1A de los pares
  // favoritos (referencia actual contra cada favorito, que es lo que
  // cambia al tocar la barra) y del par actual: al tocar un favorito
  // su objetivo verdadero ya está en caché y la liga es una sola
  // transformación directa, como en el Preview, sin doble movimiento
  // por fetch tardío. Secuencial y sin duplicar; solo llena la
  // caché, no toca pantalla. Con precios en vivo, para no construir
  // ratios con NaN y guardarlos.
  useEffect(() => {
    if (!live) return;
    const today = dateStr(new Date());
    const pairs: [string, string][] = [
      [topAsset.id, bottomAsset.id],
      ...favorites
        .filter((id) => id !== topAsset.id)
        .map((id): [string, string] => [topAsset.id, id]),
    ];
    (async () => {
      for (const [a, b] of pairs) {
        if (a === b) continue;
        const key = `${a}/${b}/${today}`;
        if (
          techCacheRef.current.has(key) ||
          techCacheRef.current.has(`${b}/${a}/${today}`) ||
          techPrefetchRef.current.has(key) ||
          lastTechSeriesRef.current?.key === `${a}/${b}`
        )
          continue;
        techPrefetchRef.current.add(key);
        try {
          const res = await fetchCandles(a, b, "1A", rates);
          if (res.candles.length > 0)
            techCacheRef.current.set(key, res.candles);
        } catch {
          // Sin red queda el camino normal: fetch al tocar y la
          // curva espera su objetivo sin caer a LOW.
        } finally {
          techPrefetchRef.current.delete(key);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, favorites, topAsset.id, bottomAsset.id]);

  function toggleFavorite(id: string) {
    setFavorites((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 2) return prev;
        return prev.filter((f) => f !== id);
      }
      return [...prev, id];
    });
  }

  // Cantidad seleccionada y resultado, en el sentido que mande: la
  // conversión es la misma convert de siempre, solo cambia quién es
  // origen y quién destino. Sin cantidad o sin precio (rates en NaN
  // antes del primer fetch, o un resultado no finito) el resultado
  // es "—" honesto, nunca NaN ni infinito en pantalla. En X-X la
  // identidad no necesita precio: el resultado es lo tecleado.
  const activeAsset = activeSide === "top" ? topAsset : bottomAsset;
  const resultAsset = activeSide === "top" ? bottomAsset : topAsset;
  const resultValue = convert(rawAmount, activeAsset.id, resultAsset.id, rates);
  const resultDisplay =
    rawAmount > 0
      ? topAsset.id === bottomAsset.id
        ? formatTypedAmount(inputValue)
        : Number.isFinite(resultValue)
          ? fmt(resultValue, resultAsset.id)
          : "—"
      : "—";
  const topDisplay =
    activeSide === "top" ? formatTypedAmount(inputValue) : resultDisplay;
  const bottomDisplay =
    activeSide === "bottom" ? formatTypedAmount(inputValue) : resultDisplay;

  // PRECIO EN VIVO ÚNICO: la misma fuente que MAIN (convert con rates
  // de la API, refresco cada 30 s). La hoja antes mostraba candleLast.c,
  // el cierre de la última vela histórica, que nunca se actualizaba con
  // el tick: la hoja, MAIN y TENSION se contradecían. Mientras no hay
  // tick en vivo (live=false) no se inventa precio: null → "—".
  // Si un precio necesario es NaN (commodity sin dato de Yahoo),
  // el precio en vivo es null y la hoja muestra "—".
  const livePriceRaw = live
    ? convert(1, topAsset.id, bottomAsset.id, rates)
    : null;
  const livePrice =
    livePriceRaw !== null && Number.isFinite(livePriceRaw)
      ? livePriceRaw
      : null;
  // ¿La última vela es la de hoy (diaria) o la hora en curso (1D)?
  // Solo entonces el precio en vivo actualiza ESA vela; si la última
  // vela es de días atrás (divisa en fin de semana), no se reescribe.
  const lastIsCurrent = (() => {
    if (candles.length === 0) return false;
    const lastT = candles[candles.length - 1].t;
    if (candleRange === "1D") {
      return lastT >= Math.floor(Date.now() / 3600000) * 3600000;
    }
    return dateStr(new Date(lastT)) === dateStr(new Date());
  })();
  // Serie que se dibuja: el historial tal cual, con la ÚLTIMA vela
  // actualizada con el precio en vivo (cierre, y máximo/mínimo si el
  // precio los rebasa). El tick cada 30 s solo toca la última vela, sin
  // refetchear el historial ni parpadear.
  const displayCandles = useMemo(() => {
    if (livePrice === null || candles.length === 0 || !lastIsCurrent)
      return candles;
    const out = candles.slice();
    const last = out[out.length - 1];
    out[out.length - 1] = {
      ...last,
      c: livePrice,
      h: Math.max(last.h, livePrice),
      l: Math.min(last.l, livePrice),
    };
    return out;
  }, [candles, livePrice, lastIsCurrent, candleRange]);
  const candleLast =
    displayCandles.length > 0
      ? displayCandles[displayCandles.length - 1]
      : null;
  const candleFirst =
    displayCandles.length > 0 ? displayCandles[0] : null;
  // Precio que se muestra en la hoja: el en vivo si hay, si no el último
  // cierre histórico. Es el MISMO precio que MAIN (convert) y que la
  // última vela de la gráfica.
  const currentPrice =
    livePrice ?? (candleLast ? candleLast.c : null);
  // Cambio de hoy, UNA sola definición en TODOS los rangos: precio
  // actual vs cierre diario anterior (la última vela diaria antes de
  // hoy UTC, de la serie técnica 1A que ya está cargada). Antes la
  // referencia salía de la serie del rango elegido y el "today"
  // cambiaba con el rango: en 1S la penúltima vela es horaria (hace
  // 1 h), en 1D la primera horaria (hace 24 h) y en All la de ayer;
  // BTC marcó +0,06% / +0,36% / +0,77% al mismo minuto. La segunda
  // línea sigue midiendo el rango elegido, como siempre. En fin de
  // semana el ancla es el cierre del viernes: el cambio de hoy de un
  // mercado cerrado es contra ese cierre, sin inventar movimiento.
  // Sin serie técnica todavía: "— today" honesto hasta que cargue.
  const todayPrev = (() => {
    const today = todayStartMs();
    for (let i = techCandles.length - 1; i >= 0; i--) {
      if (techCandles[i].t < today) return techCandles[i].c;
    }
    return null;
  })();
  const todayChange =
    currentPrice !== null && todayPrev !== null && todayPrev !== 0
      ? ((currentPrice - todayPrev) / todayPrev) * 100
      : null;
  const todayAbs =
    currentPrice !== null && todayPrev !== null
      ? currentPrice - todayPrev
      : null;
  // Cambio del rango: precio actual vs primera apertura de la serie.
  const candleChange =
    currentPrice !== null && candleFirst && candleFirst.o !== 0
      ? ((currentPrice - candleFirst.o) / candleFirst.o) * 100
      : null;
  const candleHigh =
    displayCandles.length > 0
      ? Math.max(...displayCandles.map((c) => c.h))
      : null;
  const candleLow =
    displayCandles.length > 0
      ? Math.min(...displayCandles.map((c) => c.l))
      : null;
  // Segunda línea: cambio del RANGO elegido, no siempre "todo el
  // tiempo". El texto cambia con el rango, como en el video:
  // Todo = todo el tiempo, 5A = últimos 5 años, 1A = año anterior,
  // YTD = año hasta la fecha, 3M = últimos 3 meses, 1M = último mes,
  // 1S = última semana. En 1D NO dice "today": la segunda línea mide
  // el cambio desde la APERTURA de la primera vela horaria (inicio de
  // la ventana de 24 h) hasta el precio actual, o sea las últimas
  // 24 horas; la primera línea "today" mide desde el cierre diario
  // anterior, igual en todos los rangos. Son dos anclas distintas y
  // en un día volátil difieren — poner "today" en las dos hacía ver
  // dos "today" distintos.
  const RANGE_LABEL: Record<CandleRange, string> = {
    All: "all time",
    "5A": "last 5 years",
    "1A": "previous year",
    YTD: "year to date",
    "3M": "last 3 months",
    "1M": "last month",
    "1S": "last week",
    "1D": "last 24 hours",
  };
  const rangeAbs =
    currentPrice !== null && candleFirst
      ? currentPrice - candleFirst.o
      : null;

  // Serie técnica con la última vela actualizada en vivo, igual que la
  // hoja: los indicadores, el volumen Y LAS CURVAS DE TENSION usan los
  // mismos datos que se ven, no un snapshot histórico distinto.
  const techLive = useMemo(() => {
    if (livePrice === null || techCandles.length === 0) return techCandles;
    const last = techCandles[techCandles.length - 1];
    if (dateStr(new Date(last.t)) !== dateStr(new Date())) return techCandles;
    const out = techCandles.slice();
    out[out.length - 1] = {
      ...last,
      c: livePrice,
      h: Math.max(last.h, livePrice),
      l: Math.min(last.l, livePrice),
    };
    return out;
  }, [techCandles, livePrice]);

  // Serie que alimenta las curvas de TENSION, resuelta en el mismo
  // render del cambio de par: si la serie cargada ya es del par
  // actual se usa tal cual; si el par está en caché (precarga de
  // favoritos o inverso exacto) se usa esa al instante, sin esperar
  // el efecto que la copia a techCandles. Así el nivel verdadero
  // existe al tocar y la liga arranca una sola vez, directo. Si no
  // hay serie del par todavía: ready=false y abajo mantiene su
  // forma anterior hasta que el objetivo verdadero esté listo.
  const techChart = useMemo(() => {
    const pairKey = `${topAsset.id}/${bottomAsset.id}`;
    let base: Candle[] | null = null;
    if (techKeyLoaded === pairKey) {
      base = techCandles;
    } else {
      const today = dateStr(new Date());
      const direct = techCacheRef.current.get(`${pairKey}/${today}`);
      if (direct && direct.length > 0) {
        base = direct;
      } else {
        const invCached = techCacheRef.current.get(
          `${bottomAsset.id}/${topAsset.id}/${today}`,
        );
        if (invCached && invCached.length > 0)
          base = invertCandles(invCached);
      }
    }
    if (base === null) return { candles: [] as Candle[], ready: false };
    if (livePrice === null || base.length === 0)
      return { candles: base, ready: true };
    const last = base[base.length - 1];
    if (dateStr(new Date(last.t)) !== dateStr(new Date()))
      return { candles: base, ready: true };
    const out = base.slice();
    out[out.length - 1] = {
      ...last,
      c: livePrice,
      h: Math.max(last.h, livePrice),
      l: Math.min(last.l, livePrice),
    };
    return { candles: out, ready: true };
    // expanded en deps: al entrar a TENSION se relee la caché que la
    // precarga llenó mientras se estaba en MAIN.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    topAsset.id,
    bottomAsset.id,
    techCandles,
    techKeyLoaded,
    livePrice,
    expanded,
  ]);

  // Datos clave y técnicos calculados (todo real, "—" si no hay dato).
  const tech = useMemo(() => computeTechnical(techLive), [techLive]);
  const techAllRows = tech ? [...tech.oscillators, ...tech.movingAverages] : [];
  const techScore = gaugeScore(techAllRows);
  const techVerdict = verdictFromScore(techScore);
  const vols = techLive
    .map((c) => c.v)
    .filter((v): v is number => typeof v === "number");
  const lastVol = vols.length > 0 ? vols[vols.length - 1] : undefined;
  const last30Vols = vols.slice(-30);

  const avgVol30 =
    last30Vols.length >= 30
      ? last30Vols.reduce((a, b) => a + b, 0) / last30Vols.length
      : null;
  const cgCompact = (v: number | null | undefined) =>
    v === undefined ? "…" : v === null ? "—" : fmtCompact(v);
  // Estadísticas reales del par para divisas y commodities (sin
  // CoinGecko ni volumen de Coinbase): se calculan del historial
  // diario ya cargado (techLive, 1A, última vela con precio en vivo).
  // Nada inventado: sin historial suficiente, la fila queda en "—".
  const pairStats = (() => {
    const cs = techLive.filter(
      (c) => Number.isFinite(c.c) && c.c > 0 && Number.isFinite(c.h) && Number.isFinite(c.l),
    );
    if (cs.length < 31) return null;
    const closes = cs.map((c) => c.c);
    const lastC = closes[closes.length - 1];
    const hi52 = Math.max(...cs.map((c) => c.h));
    const lo52 = Math.min(...cs.map((c) => c.l));
    const chg = (n: number) =>
      closes.length > n ? (lastC / closes[closes.length - 1 - n] - 1) * 100 : null;
    const stds = rollingStd(closes, 30);
    const std = stds.length > 0 ? stds[stds.length - 1] : null;
    const last30 = cs.slice(-30);
    const avgRange =
      last30.reduce((a, c) => a + ((c.h - c.l) / c.c) * 100, 0) / last30.length;
    return {
      hi52,
      lo52,
      ch24: chg(1),
      ch30: chg(30),
      ch1y: chg(Math.min(251, closes.length - 1)),
      vol: std === null ? null : std * 100,
      level: std === null ? null : tensionLevel(std),
      avgRange,
      fromHi: hi52 > 0 ? (lastC / hi52 - 1) * 100 : null,
    };
  })();
  const fmtPct = (v: number | null) =>
    v === null || !Number.isFinite(v)
      ? "—"
      : `${v >= 0 ? "+" : ""}${v.toLocaleString("es-ES", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}%`;
  const quoteUsd = usdPerUnitNow(bottomAsset.id, rates);
  const athInQuote =
    cgData &&
    cgData.ath !== null &&
    Number.isFinite(quoteUsd) &&
    quoteUsd !== 0
      ? cgData.ath / quoteUsd
      : null;

  function swap() {
    // Una sola actualización de estado: referencia y comparación
    // cambian en el mismo render, sin estado intermedio X-X.
    setPair((p) => ({ top: p.bottom, bottom: p.top }));
  }

  // Tocar una cantidad la selecciona: arranca con el valor que ya
  // mostraba como resultado (sin símbolo ni unidad) y desde ahí ella
  // manda y la otra se recalcula. Sin cantidad o sin precio todavía
  // arranca vacía (placeholder 0) y se puede teclear igual: el
  // resultado queda en "—" hasta que haya precio, y en cuanto llega
  // se recalcula solo. En X-X se conserva lo tecleado tal cual.
  function selectSide(side: "top" | "bottom") {
    if (side === activeSide) return;
    if (rawAmount > 0 && topAsset.id !== bottomAsset.id) {
      const sideAsset = side === "top" ? topAsset : bottomAsset;
      const seed = convert(rawAmount, activeAsset.id, sideAsset.id, rates);
      setInputValue(
        Number.isFinite(seed) && seed > 0
          ? seedAmountString(seed, sideAsset.id)
          : "",
      );
    } else if (rawAmount <= 0) {
      setInputValue("");
    }
    setActiveSide(side);
  }

  function handleInput(
    side: "top" | "bottom",
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    // El toque ya seleccionó ese lado al enfocar (selectSide); si un
    // cambio llegara sin selección previa, se selecciona y no se
    // teclea sobre el texto del resultado (con símbolo y unidad).
    if (side !== activeSide) {
      selectSide(side);
      return;
    }
    setInputValue(
      normalizeTypedAmount(e.target.value, activeAsset.id, inputValue),
    );
  }

  return (
    <>
      <GlobalStyles />
      <div
        className="lens-app"
        style={{
          background: "transparent",
          height: "100dvh",
          maxHeight: "100dvh",
          overflow: "hidden",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          fontFamily: "monospace",
          opacity: mounted ? 1 : 0,
          transform: mounted ? "translateY(0)" : "translateY(16px)",
          transition: "opacity 0.9s ease, transform 0.9s ease",
          maxWidth: 480,
          margin: "0 auto",
        }}
      >
        {/* header */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "32px 20px 0",
          }}
        >
          <span
            style={{
              fontFamily: "sans-serif",
              fontWeight: 200,
              fontSize: expanded ? 18 : 27,
              letterSpacing: "0.38em",
              color: "rgba(255,255,255,0.75)",
            }}
          >
            l e n s
          </span>
          <LiveIndicator live={live} />
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* PRINCIPAL */}
          {!expanded && (
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 28px",
              }}
            >
              <div style={{ textAlign: "center", marginBottom: 8 }}>
                <input
                  value={topDisplay}
                  onChange={(e) => handleInput("top", e)}
                  onFocus={() => selectSide("top")}
                  inputMode="decimal"
                  aria-label={`amount ${topAsset.label}`}
                  placeholder="0"
                  style={{
                    fontSize: 58,
                    fontFamily: "sans-serif",
                    fontWeight: 200,
                    color:
                      activeSide === "top"
                        ? inputValue
                          ? "#fff"
                          : "rgba(255,255,255,0.18)"
                        : "rgba(255,255,255,0.52)",
                    letterSpacing: "-0.01em",
                    lineHeight: 1,
                    background: "none",
                    border: "none",
                    outline: "none",
                    textAlign: "center",
                    width: "100%",
                    caretColor: "rgba(255,255,255,0.4)",
                  }}
                />
                <div style={{ marginTop: 12 }}>
                  <CurrencyPill
                    asset={topAsset}
                    onClick={() => setSelectingFor("top")}
                  />
                </div>
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 8,
                    letterSpacing: "0.18em",
                    color: "rgba(255,255,255,0.15)",
                  }}
                >
                  {topAsset.name.toUpperCase()}
                </div>
              </div>

              <button
                className="lens-swap-btn"
                onClick={swap}
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  cursor: "pointer",
                  color: "rgba(255,255,255,0.55)",
                  fontSize: 17,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "18px 0",
                }}
              >
                ⇅
              </button>

              <div style={{ textAlign: "center", marginTop: 6, width: "100%" }}>
                <input
                  value={bottomDisplay}
                  onChange={(e) => handleInput("bottom", e)}
                  onFocus={() => selectSide("bottom")}
                  inputMode="decimal"
                  aria-label={`amount ${bottomAsset.label}`}
                  placeholder="0"
                  style={{
                    fontSize: 44,
                    fontFamily: "sans-serif",
                    fontWeight: 200,
                    color:
                      activeSide === "bottom"
                        ? inputValue
                          ? "#fff"
                          : "rgba(255,255,255,0.18)"
                        : "rgba(255,255,255,0.52)",
                    letterSpacing: "-0.01em",
                    lineHeight: 1,
                    background: "none",
                    border: "none",
                    outline: "none",
                    textAlign: "center",
                    width: "100%",
                    caretColor: "rgba(255,255,255,0.4)",
                  }}
                />
                <div style={{ marginTop: 12 }}>
                  <CurrencyPill
                    asset={bottomAsset}
                    onClick={() => setSelectingFor("bottom")}
                  />
                </div>
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 8,
                    letterSpacing: "0.18em",
                    color: "rgba(255,255,255,0.15)",
                  }}
                >
                  {bottomAsset.name.toUpperCase()}
                </div>
              </div>

              <div
                className="lens-open-tension"
                onClick={() => setExpanded(true)}
                style={{
                  marginTop: 7,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  cursor: "pointer",
                  minHeight: 44,
                  padding: "10px 18px",
                  position: "relative",
                }}
              >
                <div
                  className="lens-open-bar"
                  style={{
                    width: 28,
                    height: 1,
                    borderRadius: 1,
                    background: "rgba(255,255,255,0.20)",
                  }}
                />
                <span
                  style={{
                    fontSize: 7.5,
                    letterSpacing: "0.18em",
                    color: "rgba(255,255,255,0.18)",
                    textTransform: "uppercase",
                  }}
                >
                  relative tension
                </span>
              </div>
            </div>
          )}

          {/* TENSIÓN */}
          {expanded && (
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                padding: "20px 16px 0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 14,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 5,
                    position: "relative",
                  }}
                >
                  <div
                    className="lens-t-tick gray"
                    style={{
                      width: 48,
                      height: 1.5,
                      borderRadius: 1,
                      margin: "0 auto -6.25px",
                      alignSelf: "center",
                      flex: "none",
                      display: "block",
                      position: "relative",
                      zIndex: 1,
                      transform: "translateY(0.25px)",
                    }}
                  />
                  <CurrencyPill
                    asset={topAsset}
                    onClick={() => setSelectingFor("top")}
                  />
                  {/* "reference" recargada sobre el borde inferior de la
                      burbuja: a caballo del borde, fondo negro para que el
                      borde se corte limpio detrás de la palabra. */}
                  <span
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: "50%",
                      transform: "translate(-50%, 50%)",
                      background: "#000",
                      padding: "0 6px",
                      fontSize: 7.5,
                      letterSpacing: "0.12em",
                      color: "rgba(220,220,220,0.40)",
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                      zIndex: 1,
                    }}
                  >
                    reference
                  </span>
                </div>
                <button
                  className="lens-swap-btn"
                  onClick={swap}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(255,255,255,0.10)",
                    cursor: "pointer",
                    color: "rgba(255,255,255,0.40)",
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  ⇅
                </button>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                    alignItems: "center",
                    position: "relative",
                  }}
                >
                  <div
                    className="lens-t-tick blue"
                    style={{
                      width: 48,
                      height: 1.5,
                      borderRadius: 1,
                      margin: "0 auto -6.25px",
                      alignSelf: "center",
                      flex: "none",
                      display: "block",
                      position: "relative",
                      zIndex: 1,
                      transform: "translateY(0.25px)",
                    }}
                  />
                  <CurrencyPill
                    asset={bottomAsset}
                    onClick={() => setSelectingFor("bottom")}
                  />
                  {/* "comparison" recargada sobre el borde inferior de la
                      burbuja, igual que "reference" en la izquierda. */}
                  <span
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: "50%",
                      transform: "translate(-50%, 50%)",
                      background: "#000",
                      padding: "0 6px",
                      fontSize: 7.5,
                      letterSpacing: "0.12em",
                      color: "rgba(110,185,245,0.50)",
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                      zIndex: 1,
                    }}
                  >
                    comparison
                  </span>
                </div>
              </div>

{candleOpen && showTechDetail ? (
                <div
                  className="lens-candle-sheet"
                  style={{
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    background: "#050505",
                    borderTop: "1px solid rgba(255,255,255,0.08)",
                    borderRadius: "20px 20px 0 0",
                    overflow: "auto",
                    margin: "0 -16px",
                    animation:
                      "candleSheet 0.32s cubic-bezier(0.4,0,0.2,1)",
                  }}
                >
                  {/* X: cierra la vista y vuelve a la hoja de velas */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      padding: "12px 16px 0",
                      flex: "none",
                    }}
                  >
                    <button
                      className="lens-cs-close"
                      onClick={() => setShowTechDetail(false)}
                      aria-label="close technical data"
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "rgba(255,255,255,0.7)",
                        fontSize: 18,
                        lineHeight: 1,
                        padding: 4,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <div
                    style={{
                      textAlign: "center",
                      fontFamily:
                        "Inter, system-ui, -apple-system, sans-serif",
                      fontWeight: 800,
                      fontSize: 18,
                      color: "#fff",
                      letterSpacing: "-0.01em",
                      padding: "4px 16px 0",
                      flex: "none",
                    }}
                  >
                    {topAsset.label}-{bottomAsset.label} technical data
                  </div>
                  {tech ? (
                    <>
                      <TechGaugeBlock
                        title="Summary"
                        rows={[...tech.oscillators, ...tech.movingAverages]}
                      />
                      <TechGaugeBlock title="Oscillators" rows={tech.oscillators} />
                      <TechGaugeBlock
                        title="Moving Averages"
                        rows={tech.movingAverages}
                      />
                      <TechTable title="Oscillators" rows={tech.oscillators} />
                      <TechTable
                        title="Moving Averages"
                        rows={tech.movingAverages}
                      />
                      {/* pivotes con el OHLC real del día anterior */}
                      <div style={{ padding: "22px 16px 0" }}>
                        <h3
                          style={{
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 800,
                            fontSize: 18,
                            color: "#fff",
                            letterSpacing: "-0.01em",
                            marginBottom: 6,
                          }}
                        >
                          Pivots
                        </h3>
                        {tech.pivots ? (
                          <div
                            style={{
                              fontFamily:
                                "Inter, system-ui, -apple-system, sans-serif",
                              fontSize: 12,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                padding: "8px 0",
                                borderBottom:
                                  "1px solid rgba(255,255,255,0.10)",
                                color: "rgba(255,255,255,0.45)",
                              }}
                            >
                              <span style={{ flex: 1 }}>Pivot</span>
                              {["Classic", "Fibonacci", "Camarilla", "Wood"].map(
                                (h) => (
                                  <span
                                    key={h}
                                    style={{ width: 64, textAlign: "right" }}
                                  >
                                    {h}
                                  </span>
                                ),
                              )}
                            </div>
                            {["R3", "R2", "R1", "P", "S1", "S2", "S3"].map(
                              (label, i) => (
                                <div
                                  key={label}
                                  style={{
                                    display: "flex",
                                    padding: "9px 0",
                                    borderBottom:
                                      "1px solid rgba(255,255,255,0.05)",
                                    color: "rgba(255,255,255,0.9)",
                                  }}
                                >
                                  <span style={{ flex: 1, fontWeight: 700 }}>
                                    {label}
                                  </span>
                                  <span style={{ width: 64, textAlign: "right" }}>
                                    {fmtPhoto(tech.pivots!.classic[i])}
                                  </span>
                                  <span style={{ width: 64, textAlign: "right" }}>
                                    {fmtPhoto(tech.pivots!.fib[i])}
                                  </span>
                                  <span style={{ width: 64, textAlign: "right" }}>
                                    {fmtPhoto(tech.pivots!.camarilla[i])}
                                  </span>
                                  <span style={{ width: 64, textAlign: "right" }}>
                                    {fmtPhoto(tech.pivots!.wood[i])}
                                  </span>
                                </div>
                              ),
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: 12,
                              color: "rgba(255,255,255,0.35)",
                              padding: "8px 0",
                            }}
                          >
                            —
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div
                      style={{
                        padding: "32px 0",
                        textAlign: "center",
                        fontSize: 12,
                        color: "rgba(255,255,255,0.35)",
                      }}
                    >
                      loading…
                    </div>
                  )}
                  {/* exención de responsabilidad, como en el video */}
                  <div
                    style={{
                      padding: "24px 16px 48px",
                      flex: "none",
                    }}
                  >
                    <h3
                      style={{
                        fontFamily:
                          "Inter, system-ui, -apple-system, sans-serif",
                        fontWeight: 800,
                        fontSize: 16,
                        color: "rgba(255,255,255,0.6)",
                        marginBottom: 8,
                      }}
                    >
                      Disclaimer
                    </h3>
                    <p
                      style={{
                        fontFamily:
                          "Inter, system-ui, -apple-system, sans-serif",
                        fontSize: 13,
                        lineHeight: 1.6,
                        color: "rgba(255,255,255,0.55)",
                      }}
                    >
                      This content does not constitute investment advice and
                      does not take into account your personal circumstances.
                      It should not be interpreted as a recommendation to buy,
                      sell or hold any asset. Please do your own research.
                    </p>
                  </div>
                </div>
              ) : candleOpen ? (
                <div
                  className="lens-candle-sheet"
                  style={{
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    background: "#050505",
                    borderTop: "1px solid rgba(255,255,255,0.08)",
                    borderRadius: "20px 20px 0 0",
                    overflow: "auto",
                    margin: "0 -16px",
                    animation:
                      "candleSheet 0.32s cubic-bezier(0.4,0,0.2,1)",
                  }}
                >
                  {/* handle: baja la hoja y vuelve Lens normal */}
                  <button
                    className="lens-cs-handle"
                    onClick={() => {
                      setCandleOpen(false);
                      setShowTechDetail(false);
                    }}
                    aria-label="cerrar velas"
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: "10px 0 2px",
                      display: "flex",
                      justifyContent: "center",
                      flex: "none",
                    }}
                  >
                    <span
                      style={{
                        width: 40,
                        height: 4,
                        borderRadius: 2,
                        background: "rgba(255,255,255,0.25)",
                        display: "block",
                      }}
                    />
                  </button>
                  {/* encabezado: par centrado, solo texto blanco bold sobre
                      el mismo negro de la hoja, sin rectángulo ni píldora
                      detrás (el cuadrado gris de la foto era un overlay del
                      ejemplo, no parte del diseño). */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      padding: "8px 16px 0",
                      flex: "none",
                    }}
                  >
                    <span
                      style={{
                        fontFamily:
                          "Inter, system-ui, -apple-system, sans-serif",
                        fontWeight: 800,
                        fontSize: 28,
                        color: "#fff",
                        letterSpacing: "-0.01em",
                      }}
                    >
                      {topAsset.label}-{bottomAsset.label}
                    </span>
                  </div>
                  {/* precio + cambios */}
                  {candleStatus === "ok" && candleLast ? (
                    <div
                      style={{
                        padding: "6px 16px 0",
                        flex: "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "baseline",
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 800,
                            fontSize: 40,
                            color: "#fff",
                            lineHeight: 1.1,
                            letterSpacing: "-0.01em",
                          }}
                        >
                          {currentPrice !== null
                            ? fmtPhoto(currentPrice)
                            : "—"}
                        </span>
                        <span
                          style={{
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 700,
                            fontSize: 11,
                            color: "rgba(255,255,255,0.45)",
                          }}
                        >
                          {bottomAsset.label}
                        </span>
                      </div>
                      <div
                        style={{
                          fontFamily:
                            "Inter, system-ui, -apple-system, sans-serif",
                          fontWeight: 700,
                          fontSize: 14,
                          marginTop: 4,
                          color:
                            todayChange === null
                              ? "rgba(255,255,255,0.35)"
                              : todayChange >= 0
                                ? "#26a69a"
                                : "#ef5350",
                        }}
                      >
                        {todayChange === null || todayAbs === null
                          ? "— today"
                          : `${todayAbs >= 0 ? "+" : ""}${fmtAbsChange(todayAbs, currentPrice ?? todayAbs)} ${todayChange >= 0 ? "+" : ""}${todayChange.toFixed(2).replace(".", ",")}% today`}
                      </div>
                      <div
                        style={{
                          fontFamily:
                            "Inter, system-ui, -apple-system, sans-serif",
                          fontWeight: 700,
                          fontSize: 14,
                          marginTop: 2,
                          color:
                            candleChange === null
                              ? "rgba(255,255,255,0.35)"
                              : candleChange >= 0
                                ? "#26a69a"
                                : "#ef5350",
                        }}
                      >
                        {candleChange === null || rangeAbs === null
                          ? `— ${RANGE_LABEL[candleRange]}`
                          : `${rangeAbs >= 0 ? "+" : ""}${fmtAbsChange(rangeAbs, currentPrice ?? rangeAbs)} ${candleChange >= 0 ? "+" : ""}${candleChange.toFixed(2).replace(".", ",")}% ${RANGE_LABEL[candleRange]}`}
                      </div>
                      </div>
                      {/* botón píldora de gráfica, a la derecha del precio
                          como en la foto: cambia entre línea y velas. */}
                      <button
                        className="lens-cs-icon-btn"
                        onClick={() =>
                          setChartMode((m) =>
                            m === "line" ? "candles" : "line",
                          )
                        }
                        aria-label={
                          chartMode === "line" ? "ver velas" : "ver línea"
                        }
                        style={{
                          background: "rgba(255,255,255,0.05)",
                          border: "1px solid rgba(255,255,255,0.10)",
                          borderRadius: 16,
                          cursor: "pointer",
                          color: "rgba(255,255,255,0.55)",
                          fontSize: 12,
                          padding: "6px 12px",
                          lineHeight: 1,
                          flex: "none",
                        }}
                      >
                        {chartMode === "line" ? (
                          /* Ícono de velas: lo que se abre al picarle. */
                          <svg
                            width="22"
                            height="18"
                            viewBox="0 0 24 20"
                            fill="none"
                            style={{ display: "block" }}
                            aria-hidden="true"
                          >
                            <g shapeRendering="crispEdges" stroke="#fff" strokeWidth="2" fill="none">
                              <path d="M7 5v3M7 14v3M17 1v3M17 15v4" />
                              <rect x="5" y="8" width="5" height="6" />
                              <rect x="14" y="4" width="6" height="11" />
                            </g>
                          </svg>
                        ) : (
                        <svg
                          width="22"
                          height="18"
                          viewBox="0 0 24 20"
                          fill="none"
                          style={{ display: "block" }}
                          aria-hidden="true"
                        >
                          <defs>
                            <pattern
                              id="lensChartDots"
                              width="3"
                              height="3"
                              patternUnits="userSpaceOnUse"
                            >
                              <circle
                                cx="1.5"
                                cy="1.5"
                                r="0.7"
                                fill="currentColor"
                              />
                            </pattern>
                          </defs>
                          <path
                            d="M1 12 L6 6 L10 10 L15 4 L23 8 L23 19 L1 19 Z"
                            fill="url(#lensChartDots)"
                          />
                          <polyline
                            points="1,12 6,6 10,10 15,4 23,8"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: "14px 16px 0",
                        fontSize: 12,
                        color: "rgba(255,255,255,0.35)",
                        flex: "none",
                      }}
                    >
                      {candleStatus === "loading"
                        ? "loading history…"
                        : candleStatus === "error"
                          ? "no history"
                          : "no history for this asset"}
                    </div>
                  )}
                  {/* gráfica de velas: alto fijo para que la hoja pueda
                      hacer scroll con la sección de datos clave debajo. */}
                  <div
                    style={{
                      flex: "none",
                      height: 320,
                      padding: "12px 8px 0 0",
                    }}
                  >
                    {candleStatus === "ok" ? (
                      <CandleChart
                        mode={chartMode}
                        candles={displayCandles}
                        seriesKey={`${topAsset.id}/${bottomAsset.id}/${candleRange}`}
                      />
                    ) : (
                      <div
                        style={{
                          height: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          textAlign: "center",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 9,
                            letterSpacing: "0.1em",
                            color: "rgba(255,255,255,0.35)",
                          }}
                        >
                          {candleStatus === "loading"
                            ? "loading history…"
                            : candleStatus === "error"
                              ? "no history"
                              : "no history for this asset"}
                        </span>
                      </div>
                    )}
                  </div>
                  {candleStatus === "error" && (
                    <div style={{ textAlign: "center", flex: "none" }}>
                      <button
                        className="lens-retry-btn"
                        onClick={() => setCandleRetry((n) => n + 1)}
                        style={{
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "rgba(255,255,255,0.55)",
                          fontFamily:
                            "Inter, system-ui, -apple-system, sans-serif",
                          fontWeight: 700,
                          fontSize: 11,
                          letterSpacing: "0.02em",
                        }}
                      >
                        retry
                      </button>
                    </div>
                  )}
                  {/* rangos */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "10px 16px 18px",
                      gap: 4,
                      flex: "none",
                    }}
                  >
                    <div style={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
                      {(
                        [
                          "1D",
                          "1S",
                          "1M",
                          "3M",
                          "YTD",
                          "1A",
                          "5A",
                          "All",
                        ] as CandleRange[]
                      ).map((r) => (
                        <button
                          key={r}
                          className={
                            candleRange === r
                              ? "lens-range-btn active"
                              : "lens-range-btn"
                          }
                          onClick={() => setCandleRange(r)}
                          style={{
                            background:
                              candleRange === r
                                ? "rgba(255,255,255,0.14)"
                                : "transparent",
                            border: "none",
                            borderRadius: 8,
                            cursor: "pointer",
                            color:
                              candleRange === r
                                ? "rgba(255,255,255,0.95)"
                                : "rgba(255,255,255,0.45)",
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 700,
                            fontSize: 12,
                            letterSpacing: 0,
                            padding: "5px 8px",
                          }}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* datos clave: filas reales (CoinGecko + volumen real
                      de las velas de Coinbase). Open Interest y
                      Liquidations quedan en "—": no hay fuente gratuita
                      fiable sin key, nunca se inventa un número. */}
                  <div
                    style={{
                      flex: "none",
                      borderTop:
                        "1px solid rgba(255,255,255,0.08)",
                      padding: "20px 16px 12px",
                    }}
                  >
                    <h2
                      style={{
                        fontFamily:
                          "Inter, system-ui, -apple-system, sans-serif",
                        fontWeight: 800,
                        fontSize: 20,
                        color: "#fff",
                        letterSpacing: "-0.01em",
                        marginBottom: 4,
                      }}
                    >
                      Key Statistics
                    </h2>
                    {CRYPTO_IDS.has(topAsset.id) ? (
                      <>
                      <StatRow
                        label="Volume"
                        value={
                          lastVol === undefined ? "—" : fmtCompact(lastVol)
                        }
                      />
                      <StatRow
                        label="Average Volume (30D)"
                        value={avgVol30 === null ? "—" : fmtCompact(avgVol30)}
                      />
                      <StatRow
                        label="Market Cap"
                        value={cgCompact(cgData?.market_cap)}
                        suffix={cgData?.market_cap != null ? "USD" : undefined}
                      />
                      <StatRow
                        label="Fully Diluted Market Cap"
                        value={cgCompact(cgData?.fully_diluted_valuation)}
                        suffix={
                          cgData?.fully_diluted_valuation != null
                            ? "USD"
                            : undefined
                        }
                      />
                      <StatRow
                        label="24h Trading Volume"
                        value={cgCompact(cgData?.total_volume)}
                        suffix={cgData?.total_volume != null ? "USD" : undefined}
                      />
                      <StatRow
                        label="All-Time High"
                        value={athInQuote === null ? "—" : fmtPhoto(athInQuote)}
                        suffix={athInQuote === null ? undefined : bottomAsset.label}
                      />
                      <StatRow
                        label="Circulating Supply"
                        value={cgCompact(cgData?.circulating_supply)}
                      />
                      <StatRow
                        label="Total Supply"
                        value={cgCompact(cgData?.total_supply)}
                      />
                      <StatRow label="Open Interest" value="—" />
                      <StatRow label="24h Liquidations" value="—" />
                      </>
                    ) : (
                      <>
                        <StatRow
                          label="52-Week High"
                          value={pairStats ? fmtPhoto(pairStats.hi52) : "—"}
                          suffix={pairStats ? bottomAsset.label : undefined}
                        />
                        <StatRow
                          label="52-Week Low"
                          value={pairStats ? fmtPhoto(pairStats.lo52) : "—"}
                          suffix={pairStats ? bottomAsset.label : undefined}
                        />
                        <StatRow
                          label="Change 24h"
                          value={pairStats ? fmtPct(pairStats.ch24) : "—"}
                        />
                        <StatRow
                          label="Change 30D"
                          value={pairStats ? fmtPct(pairStats.ch30) : "—"}
                        />
                        <StatRow
                          label="Change 1Y"
                          value={pairStats ? fmtPct(pairStats.ch1y) : "—"}
                        />
                        <StatRow
                          label="Volatility (30D)"
                          value={
                            pairStats && pairStats.vol !== null
                              ? `${pairStats.vol.toLocaleString("es-ES", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}% ${pairStats.level ?? ""}`.trim()
                              : "—"
                          }
                        />
                        <StatRow
                          label="Average Daily Range (30D)"
                          value={
                            pairStats
                              ? `${pairStats.avgRange.toLocaleString("es-ES", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}%`
                              : "—"
                          }
                        />
                        <StatRow
                          label="From 52-Week High"
                          value={pairStats ? fmtPct(pairStats.fromHi) : "—"}
                        />
                      </>
                    )}
                  </div>
                  {/* datos técnicos: velocímetro resumen como en el video. */}
                  <div
                    style={{
                      flex: "none",
                      borderTop:
                        "1px solid rgba(255,255,255,0.08)",
                      padding: "20px 16px 8px",
                    }}
                  >
                    <h2
                      style={{
                        fontFamily:
                          "Inter, system-ui, -apple-system, sans-serif",
                        fontWeight: 800,
                        fontSize: 20,
                        color: "#fff",
                        letterSpacing: "-0.01em",
                      }}
                    >
                      Technical Data
                    </h2>
                    {tech ? (
                      <div
                        style={{
                          position: "relative",
                          paddingTop: 10,
                          marginTop: 4,
                        }}
                      >
                        <Gauge score={techScore} size={220} />
                        <span
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 96,
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 700,
                            fontSize: 12,
                            color: "#ef5350",
                          }}
                        >
                          Strong Sell
                        </span>
                        <span
                          style={{
                            position: "absolute",
                            left: 34,
                            top: 44,
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 600,
                            fontSize: 12,
                            color: "rgba(255,255,255,0.5)",
                          }}
                        >
                          Sell
                        </span>
                        <span
                          style={{
                            position: "absolute",
                            left: "50%",
                            top: 8,
                            transform: "translateX(-50%)",
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 600,
                            fontSize: 12,
                            color: "rgba(255,255,255,0.5)",
                          }}
                        >
                          Neutral
                        </span>
                        <span
                          style={{
                            position: "absolute",
                            right: 34,
                            top: 44,
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 600,
                            fontSize: 12,
                            color: "rgba(255,255,255,0.5)",
                          }}
                        >
                          Buy
                        </span>
                        <span
                          style={{
                            position: "absolute",
                            right: 0,
                            top: 96,
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 700,
                            fontSize: 12,
                            color: "rgba(255,255,255,0.5)",
                            textAlign: "right",
                          }}
                        >
                          Strong
                          <br />
                          Buy
                        </span>
                        <div
                          style={{
                            textAlign: "center",
                            fontFamily:
                              "Inter, system-ui, -apple-system, sans-serif",
                            fontWeight: 800,
                            fontSize: 20,
                            color: techVerdict.color,
                            marginTop: 2,
                          }}
                        >
                          {techVerdict.label}
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          padding: "24px 0",
                          textAlign: "center",
                          fontSize: 12,
                          color: "rgba(255,255,255,0.35)",
                        }}
                      >
                        loading…
                      </div>
                    )}
                    <div style={{ textAlign: "center", padding: "14px 0 8px" }}>
                      <button
                        className="lens-more-btn"
                        onClick={() => setShowTechDetail(true)}
                        style={{
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "rgba(255,255,255,0.9)",
                          fontFamily:
                            "Inter, system-ui, -apple-system, sans-serif",
                          fontWeight: 800,
                          fontSize: 15,
                        }}
                      >
                        More technical data <span style={{ color: "rgba(255,255,255,0.55)" }}>›</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className="lens-chart-box"
                    style={{
                      height:
                        topAsset.id === bottomAsset.id ? "368px" : "180px",
                      flex: "none",
                      position: "relative",
                      borderRadius: 18,
                      overflow: "hidden",
                      background: "rgba(255,255,255,0.005)",
                      border: "1px solid rgba(255,255,255,0.14)",
                      marginBottom: 8,
                    }}
                  >
                    <TensionChart
                      topId={topAsset.id}
                      bottomId={bottomAsset.id}
                      rates={rates}
                      candles={techChart.candles}
                      livePrice={livePrice}
                      onOpenCandles={() => { setChartMode("line"); setCandleOpen(true); }}
                    />
                  </div>

              <div style={{ textAlign: "center", marginBottom: 6 }}>
                <span
                  style={{
                    fontSize: 7,
                    letterSpacing: "0.12em",
                    color: "rgba(255,255,255,0.12)",
                    textTransform: "uppercase",
                  }}
                >
                  {topAsset.id === bottomAsset.id
                    ? "pair synchronization"
                    : "asset value relation"}
                </span>
              </div>

              {topAsset.id !== bottomAsset.id && (
                <>
              <div
                className="lens-chart-box"
                style={{
                  height: "180px",
                  flex: "none",
                  borderRadius: 18,
                  overflow: "hidden",
                  background: "rgba(255,255,255,0.005)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  marginBottom: 8,
                }}
              >
                <RelativeStrengthChart
                  topId={topAsset.id}
                  bottomId={bottomAsset.id}
                  candles={techChart.candles}
                  livePrice={livePrice}
                  ready={techChart.ready}
                />
              </div>

              <div style={{ textAlign: "center", marginBottom: 6 }}>
                <span
                  style={{
                    fontSize: 7,
                    letterSpacing: "0.12em",
                    color: "rgba(255,255,255,0.12)",
                    textTransform: "uppercase",
                  }}
                >
                  relative tension
                </span>
              </div>
                </>
              )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Bandeja + MAIN/TENSION en un solo vidrio transparente
            (Parche 36): sin panel gris opaco, sin línea recta que
            la corte de la pantalla y sin corte de tono a media
            altura; el velo se disuelve difuminado hacia arriba y
            el fondo se insinúa detrás, mismo idioma que el resto. */}
        <div
          className="lens-dock"
          style={{
            display: expanded && candleOpen ? "none" : "block",
            flex: "none",
          }}
        >
        <div
          className="lens-fav-wrap"
          style={{
            padding: "10px 10px 4px",
          }}
        >
          <FavoritesBar
            favorites={favorites}
            selected={bottomAsset.id}
            onSelect={(id) =>
              // Elegir el activo de arriba entra en sintonización X-X.
              setPair((p) => ({ ...p, bottom: getAsset(id) }))
            }
            onOpenCatalog={() => setShowCatalog(true)}
          />
        </div>

        {/* tabs */}
        <div
          className="lens-tabs"
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 26,
            padding: "1px 0 3px",
          }}
        >
          {["MAIN", "TENSION"].map((label, i) => {
            const active = i === 0 ? !expanded : expanded;
            const revealed = revealedTab === label;
            return (
              <button
                key={label}
                className={
                  "lens-tab-btn" +
                  (active ? " active" : "") +
                  (revealed ? " revealed" : "")
                }
                onPointerDown={() => revealTab(label, null)}
                onPointerUp={() => fadeTab(1900)}
                onPointerCancel={() => fadeTab(1900)}
                onPointerLeave={() => {
                  if (revealed) fadeTab(1900);
                }}
                onFocus={() => revealTab(label, null)}
                onBlur={() => fadeTab(350)}
                onClick={() => {
                  setExpanded(i === 1);
                  if (i === 0) setCandleOpen(false);
                  revealTab(label, 1900);
                }}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "monospace",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        </div>
      </div>

      {/* Una sola hoja de buscador (Parche 35): la cruz (+) marca
          favoritos como siempre; cualquiera de las dos burbujitas
          (MAIN y TENSION) abre esta misma hoja y tocar un activo lo
          asigna a ese lado y cierra con la liga. Elegir el activo
          del otro lado entra en sintonización X-X, sin intercambiar
          el par y sin tocar favoritos. */}
      {(showCatalog || selectingFor) && (
        <CatalogSheet
          favorites={favorites}
          onToggle={toggleFavorite}
          onPick={
            selectingFor
              ? (id) => {
                  setPair((p) =>
                    selectingFor === "top"
                      ? { ...p, top: getAsset(id) }
                      : { ...p, bottom: getAsset(id) },
                  );
                  setSelectingFor(null);
                }
              : undefined
          }
          onClose={() => {
            setShowCatalog(false);
            setSelectingFor(null);
          }}
        />
      )}
    </>
  );
}

function GlobalStyles() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `      *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
      html, body { background: #000; height: 100%; overflow: hidden; overscroll-behavior: none; }
      body { position: fixed; inset: 0; width: 100%; }
      #root { height: 100dvh; overflow: hidden; overscroll-behavior: none; }
      input::placeholder { color: rgba(255,255,255,0.18); }
      @keyframes breathe { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
      @keyframes slideUp { from { transform: translate(-50%, 100%); } to { transform: translate(-50%, 0); } }
      @keyframes candleExpand { from { transform: translateY(24px); opacity: 0.4; } to { transform: translateY(0); opacity: 1; } }
      @keyframes candleSheet { from { transform: translateY(100%); } to { transform: translateY(0); } }
      @keyframes pillFade { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }
      ::-webkit-scrollbar { width: 0; }

      /* ═══ Parche 34: material EXACTO de oquorum (Luis, 2026-12-14) ═══
         Portado del prototipo aprobado en el Preview (lens-preview),
         que a su vez copió los tokens y las tres capas de fondo tal
         cual del theme.css de oquorum: negro negro, dos burbujas
         grandes muy muy tenues detrás (arriba más chica, abajo más
         grande) bajo el vidrio traslúcido esmerilado tipo privacidad
         que las difumina, y un solo vidrio líquido transparente
         (velo apenas oscuro, desenfoque de lo de atrás, filo de luz
         en el borde) en botones, burbujas y superficies, sin grises
         opacos distintos. Solo cambia el material: ningún elemento
         se mueve ni se elimina, tamaños, tipografía y datos intactos
         (rojo/verde y curvas blanco/azul incluidos). Donde el estilo
         inline de siempre pisaría el material, la regla lleva
         !important solo en la propiedad de material. */
      :root {
        --oq-hairline: rgba(255, 255, 255, 0.14);
        --oq-hairline-soft: rgba(255, 255, 255, 0.08);
        /* la hoja grande (conversaciones, crear, casilla, menús) */
        --oq-glass-sheet:
          linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.012) 42%, rgba(255, 255, 255, 0.03)),
          rgba(10, 10, 12, 0.22);
        /* la tarjeta dentro de la hoja o sobre el fondo */
        --oq-glass-card:
          linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.02)),
          rgba(16, 16, 18, 0.18);
        /* el botón/bolita, y su estado al pasar o picar */
        --oq-glass-btn:
          linear-gradient(180deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.03)),
          rgba(16, 16, 18, 0.22);
        --oq-glass-btn-strong:
          linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.05)),
          rgba(24, 24, 26, 0.4);
        --oq-btn-border: rgba(255, 255, 255, 0.18);
        --oq-btn-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.16),
          inset 0 -1px 0 rgba(255, 255, 255, 0.04),
          0 6px 18px rgba(0, 0, 0, 0.35);
        --oq-sheet-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.2),
          inset 0 -1px 0 rgba(255, 255, 255, 0.05),
          0 24px 60px rgba(0, 0, 0, 0.42);
        --oq-card-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.14),
          inset 0 -1px 0 rgba(255, 255, 255, 0.04),
          0 10px 28px rgba(0, 0, 0, 0.28);
        --oq-ease: cubic-bezier(0.32, 0.72, 0, 1);
      }

      /* Fondo de toda la aplicación, en las mismas tres capas:
         1. negro negro de base; 2. las dos burbujas; 3. el vidrio
         traslúcido tipo privacidad encima. El contenido vive
         arriba de estas capas. */
      body::before {
        /* capa 2: las burbujas — cuerpo con aro apenas marcado y
           brillo arriba a la izquierda, como esfera de vidrio */
        content: ""; position: fixed; inset: 0; z-index: 0; pointer-events: none;
        background:
          /* brillo de la burbuja de arriba */
          radial-gradient(circle 14vmin at 73% 0%, rgba(255, 255, 255, 0.2), transparent 70%),
          /* brillo de la burbuja de abajo */
          radial-gradient(circle 22vmin at 4% 80%, rgba(255, 255, 255, 0.17), transparent 70%),
          /* burbuja de arriba, más chica */
          radial-gradient(circle 34vmin at 82% 8%,
            rgba(255, 255, 255, 0.17) 0%,
            rgba(255, 255, 255, 0.075) 46%,
            rgba(255, 255, 255, 0.025) 72%,
            rgba(255, 255, 255, 0.08) 88%,
            rgba(255, 255, 255, 0) 96%),
          /* burbuja de abajo, más grande */
          radial-gradient(circle 56vmin at 14% 92%,
            rgba(255, 255, 255, 0.15) 0%,
            rgba(255, 255, 255, 0.06) 46%,
            rgba(255, 255, 255, 0.02) 72%,
            rgba(255, 255, 255, 0.065) 88%,
            rgba(255, 255, 255, 0) 96%);
      }
      body::after {
        /* capa 3: el vidrio traslúcido — velo negro que apaga las
           burbujas hasta dejarlas muy tenues, desenfoque de
           privacidad sobre ellas y filo de luz diagonal apenas
           visible en la superficie */
        content: ""; position: fixed; inset: 0; z-index: 0; pointer-events: none;
        background:
          linear-gradient(115deg, rgba(255, 255, 255, 0.03), transparent 45%),
          linear-gradient(180deg, rgba(255, 255, 255, 0.014), transparent 38%, rgba(0, 0, 0, 0.16)),
          rgba(0, 0, 0, 0.42);
        -webkit-backdrop-filter: blur(30px) saturate(1.05);
        backdrop-filter: blur(30px) saturate(1.05);
      }
      .lens-app { background: transparent !important; position: relative; z-index: 1; }

      /* Línea de color de cada burbuja (reference/comparison),
         perfectamente simétrica: 48px —la mitad exacta de la
         píldora de 96px— centrada en ambas con 24px de margen
         idénticos a izquierda y derecha, difuminado espejo exacto
         en píxeles (entra en 10px, sólida hasta los 38px, sale en
         los últimos 10px), calzada sobre el borde superior con
         translateY(0.25px). Tonos de las líneas vivas de la
         gráfica, atenuados a 0.55. */
      .lens-t-tick.gray { background: linear-gradient(90deg, rgba(220,220,220,0) 0, rgba(220,220,220,0.55) 10px, rgba(220,220,220,0.55) 38px, rgba(220,220,220,0) 48px); }
      .lens-t-tick.blue { background: linear-gradient(90deg, rgba(110,185,245,0) 0, rgba(110,185,245,0.55) 10px, rgba(110,185,245,0.55) 38px, rgba(110,185,245,0) 48px); }

      /* El baño de vidrio con el material exacto: botón =
         --oq-glass-btn con su filo y su sombra; tarjeta =
         --oq-glass-card; hoja = --oq-glass-sheet con blur 32. */
      .lens-pill, .lens-swap-btn, .lens-fav-btn, .lens-fav-add,
      .lens-toggle-disc, .lens-cs-icon-btn, .lens-retry-btn {
        background: var(--oq-glass-btn) !important;
        border-color: var(--oq-btn-border) !important;
        box-shadow: var(--oq-btn-shadow);
      }
      .lens-pill, .lens-swap-btn, .lens-cs-icon-btn,
      .lens-fav-btn, .lens-fav-add {
        -webkit-backdrop-filter: blur(18px) saturate(1.6);
        backdrop-filter: blur(18px) saturate(1.6);
      }
      .lens-swap-btn { transition: transform .18s ease, background-color .18s ease, border-color .18s ease; }
      .lens-fav-add { border-style: dashed !important; }
      .lens-pill:active, .lens-swap-btn:active, .lens-fav-btn:active,
      .lens-fav-add:active, .lens-cs-icon-btn:active, .lens-retry-btn:active {
        background: var(--oq-glass-btn-strong) !important;
        border-color: rgba(255, 255, 255, 0.22) !important;
      }
      .lens-fav-btn.active {
        background: var(--oq-glass-btn-strong) !important;
        border-color: rgba(255, 255, 255, 0.22) !important;
        box-shadow: var(--oq-btn-shadow);
      }
      .lens-toggle-disc.on {
        background: rgba(255,255,255,0.88) !important;
        border: none !important;
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.65), inset 0 -1px 0 rgba(0,0,0,0.18);
      }
      .lens-icon-disc, .lens-search-box {
        background: var(--oq-glass-card) !important;
        border-color: var(--oq-hairline) !important;
        box-shadow: var(--oq-card-shadow);
      }
      .lens-search-box { transition: background-color .18s ease, border-color .18s ease, box-shadow .18s ease; }
      .lens-search-box:focus-within {
        background: var(--oq-glass-btn) !important;
        border-color: rgba(255, 255, 255, 0.28) !important;
        box-shadow: var(--oq-card-shadow);
      }
      .lens-range-btn, .lens-more-btn {
        background: var(--oq-glass-card) !important;
        box-shadow: inset 0 0 0 1px var(--oq-hairline-soft), var(--oq-card-shadow);
        border-radius: 999px !important;
      }
      .lens-more-btn { border-radius: 14px !important; }
      .lens-cs-close {
        background: var(--oq-glass-btn) !important;
        border-radius: 50% !important;
        box-shadow: inset 0 0 0 1px var(--oq-btn-border), var(--oq-btn-shadow);
        -webkit-backdrop-filter: blur(18px) saturate(1.6);
        backdrop-filter: blur(18px) saturate(1.6);
      }
      .lens-range-btn.active {
        background: var(--oq-glass-btn-strong) !important;
        border-color: rgba(255, 255, 255, 0.22) !important;
        box-shadow: inset 0 0 0 1px var(--oq-btn-border), var(--oq-btn-shadow);
      }
      .lens-range-btn:active,
      .lens-more-btn:active, .lens-cs-close:active {
        background: var(--oq-glass-btn-strong) !important;
      }
      .lens-cat-item {
        background: transparent !important;
        border-radius: 12px;
        box-shadow: inset 0 1px 0 var(--oq-hairline-soft);
        transition: background-color .18s ease, border-color .18s ease;
      }
      .lens-cat-item:active { background: rgba(255, 255, 255, 0.1) !important; }
      .lens-fav-add, .lens-retry-btn {
        transition: background-color .18s ease, border-color .18s ease;
      }
      button:focus-visible, input:focus-visible {
        outline: 1px solid rgba(255,255,255,0.35); outline-offset: 2px;
      }

      /* La bandeja inferior de activos (Parche 36, Luis exigente
         2026-12-14): habla el mismo idioma que el resto — vidrio
         líquido TRANSPARENTE, sin panel gris opaco, sin la línea
         recta completa que la cortaba de la pantalla y sin corte
         de tono a media altura. El vidrio vive en una capa trasera
         que cubre bandeja y MAIN/TENSION parejo hasta el borde
         inferior y se disuelve difuminada hacia arriba; el fondo
         con sus burbujas se insinúa detrás. Las bolitas y la cruz
         llevan el mismo vidrio de botón que píldoras y swap. */
      .lens-dock { position: relative; isolation: isolate; }
      .lens-dock::before {
        content: ""; position: absolute; left: 0; right: 0;
        top: -30px; bottom: 0; z-index: -1; pointer-events: none;
        background:
          linear-gradient(180deg, rgba(255, 255, 255, 0.035), rgba(255, 255, 255, 0.01) 35%, rgba(255, 255, 255, 0.02)),
          rgba(8, 8, 10, 0.16);
        -webkit-backdrop-filter: blur(24px) saturate(1.6);
        backdrop-filter: blur(24px) saturate(1.6);
        -webkit-mask-image: linear-gradient(180deg, transparent 0, rgba(0, 0, 0, 0.55) 18px, #000 34px);
        mask-image: linear-gradient(180deg, transparent 0, rgba(0, 0, 0, 0.55) 18px, #000 34px);
      }
      .lens-fav-wrap {
        background: transparent;
        border-top: none;
        box-shadow: none;
      }
      /* Gestos propios que la pantalla fija no toca: el scroll de
         la lista del buscador y el de la hoja de velas/datos. */
      .lens-cat-list, .lens-candle-sheet {
        overscroll-behavior: contain;
        touch-action: pan-y;
        -webkit-overflow-scrolling: touch;
      }

      /* Hoja de velas y datos técnicos: la hoja grande de oquorum
         tal cual — velo apenas oscuro, desenfoque fuerte de lo de
         atrás, filo de luz arriba y aro claro. */
      .lens-candle-sheet {
        background: var(--oq-glass-sheet) !important;
        -webkit-backdrop-filter: blur(32px) saturate(1.7);
        backdrop-filter: blur(32px) saturate(1.7);
        border-top-color: var(--oq-btn-border) !important;
        box-shadow: var(--oq-sheet-shadow);
      }
      .lens-handle > div, .lens-cs-handle span {
        background: linear-gradient(180deg, rgba(255,255,255,0.34), rgba(255,255,255,0.16)) !important;
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.18);
      }

      /* Los dos cuadrados de TENSION: la tarjeta de vidrio sobre
         las burbujas del fondo, que se insinúan a través; el velo
         va detrás del canvas y las curvas se leen perfectas. */
      .lens-chart-box {
        background: var(--oq-glass-card) !important;
        border-color: var(--oq-hairline) !important;
        box-shadow: var(--oq-card-shadow);
      }

      /* ═══ MAIN / TENSION: chico, elegante, como la pasada ═══
         En reposo casi invisible —solo la etiqueta insinuada y,
         en la pantalla activa, una rayita fina, para poder
         encontrarlo y saber dónde estás sin contorno pesado—.
         Únicamente sale el botón cuando lo presionas: aparece la
         pastilla pequeña y fina de vidrio (el botón de oquorum)
         con su etiqueta, y tras soltar unos instantes se
         desvanece otra vez. El área de toque sigue generosa
         (44px de alto) aunque la pastilla se vea chica (28px). */
      .lens-tab-btn {
        position: relative; isolation: isolate;
        background: transparent; border: none; border-bottom: none;
        box-shadow: none; border-radius: 999px;
        min-height: 44px; min-width: 92px; padding: 10px 14px;
        font-size: 8px; letter-spacing: 0.18em;
        color: rgba(255, 255, 255, 0.14);
        transition: color 0.55s ease;
        -webkit-tap-highlight-color: transparent;
      }
      .lens-tab-btn.active { color: rgba(255, 255, 255, 0.30); }
      .lens-tab-btn::before {
        content: ""; position: absolute; inset: 8px 4px; z-index: -1;
        border-radius: 999px;
        background: var(--oq-glass-btn);
        border: 1px solid var(--oq-btn-border);
        box-shadow: var(--oq-btn-shadow);
        -webkit-backdrop-filter: blur(18px) saturate(1.6);
        backdrop-filter: blur(18px) saturate(1.6);
        opacity: 0; transform: scale(0.92);
        transition: opacity 0.55s ease, transform 0.55s var(--oq-ease);
        pointer-events: none;
      }
      .lens-tab-btn::after {
        /* la rayita de la pantalla activa, insinuada en reposo */
        content: ""; position: absolute; left: 50%; bottom: 7px;
        width: 16px; height: 1px; border-radius: 1px;
        background: rgba(255, 255, 255, 0.22);
        transform: translateX(-50%); opacity: 0;
        transition: opacity 0.55s ease;
        pointer-events: none;
      }
      .lens-tab-btn.active::after { opacity: 1; }
      .lens-tab-btn.revealed, .lens-tab-btn:active, .lens-tab-btn:focus-visible {
        color: rgba(255, 255, 255, 0.78);
        transition-duration: 0.16s;
      }
      .lens-tab-btn.active.revealed, .lens-tab-btn.active:active,
      .lens-tab-btn.active:focus-visible {
        color: #fff;
      }
      .lens-tab-btn.revealed::before, .lens-tab-btn:active::before,
      .lens-tab-btn:focus-visible::before {
        opacity: 1; transform: scale(1);
        transition-duration: 0.16s, 0.3s;
      }
      .lens-tab-btn.revealed::after, .lens-tab-btn:active::after,
      .lens-tab-btn:focus-visible::after {
        opacity: 0; transition-duration: 0.16s;
      }

      /* El acceso «relative tension» de la MAIN habla lo mismo:
         como la pasada en reposo (rayita y etiqueta quedas, sin
         cápsula) y la pastilla de vidrio solo al presionarlo. */
      .lens-open-tension {
        position: relative; isolation: isolate;
        background: transparent; box-shadow: none;
        -webkit-tap-highlight-color: transparent;
      }
      .lens-open-tension::before {
        content: ""; position: absolute; inset: 7px 2px; z-index: -1;
        border-radius: 999px;
        background: var(--oq-glass-btn);
        border: 1px solid var(--oq-btn-border);
        box-shadow: var(--oq-btn-shadow);
        -webkit-backdrop-filter: blur(18px) saturate(1.6);
        backdrop-filter: blur(18px) saturate(1.6);
        opacity: 0; transform: scale(0.94);
        transition: opacity 0.45s ease, transform 0.45s var(--oq-ease);
        pointer-events: none;
      }
      .lens-open-tension:active::before {
        opacity: 1; transform: scale(1);
        transition-duration: 0.16s, 0.3s;
      }
      .lens-open-tension span { transition: color 0.45s ease; }
      .lens-open-tension:active span {
        color: rgba(255, 255, 255, 0.78) !important; transition-duration: 0.16s;
      }
      .lens-open-tension .lens-open-bar { transition: background-color 0.45s ease; }
      .lens-open-tension:active .lens-open-bar {
        background: rgba(255, 255, 255, 0.55) !important; transition-duration: 0.16s;
      }

      /* ═══ Buscador/catálogo limpio (Luis, 2026-12-14) ═══
         La hoja ya no es traslúcida: el mismo vidrio esmerilado
         de oquorum —velo de luz arriba, filo en el borde— sobre
         una base negra OPACA, sin desenfoque de lo de atrás, así
         nada de la pantalla de fondo se encima con la lista.
         El velo de detrás oscurece de verdad para que la hoja
         abra limpia. La hoja conserva su alto (82dvh) y al cambiar
         de categoría solo se sustituye la lista al instante, sin
         re-animar la subida ni fantasmas. */
      .lens-scrim { background: rgba(0, 0, 0, 0.58) !important; }
      .lens-sheet {
        background:
          linear-gradient(115deg, rgba(255, 255, 255, 0.035), rgba(255, 255, 255, 0) 45%),
          linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.012) 42%, rgba(255, 255, 255, 0.03)),
          #0a0a0c !important;
        border-top-color: var(--oq-btn-border) !important;
        box-shadow: var(--oq-sheet-shadow);
        isolation: isolate;
      }

      /* Selectores de categoría (Parche 35, calcado del Preview):
         All/Currencies/Crypto/Commodities y SOLO el seleccionado
         lleva el cuadradito/pastilla de vidrio; los demás quedan
         como texto insinuado, sin cajita, ni siquiera al
         presionarlos. Una sola pastilla de vidrio se desliza al
         seleccionado (cuenta entre 4, alto 36px como el Preview). */
      .lens-cat-pill {
        position: absolute; top: 0; height: 36px; z-index: 0; pointer-events: none;
        left: calc(16px + var(--cat-index, 0) * ((100% - 44px) / 4 + 4px));
        width: calc((100% - 44px) / 4);
        border-radius: 999px;
        background: var(--oq-glass-btn-strong);
        border: 1px solid var(--oq-btn-border);
        box-shadow: var(--oq-btn-shadow);
        transition: left 0.34s var(--oq-ease);
      }
      .lens-cat-tab, .lens-cat-tab.active, .lens-cat-tab:active {
        position: relative; z-index: 1;
        background: transparent !important; border-color: transparent !important;
        box-shadow: none !important;
        -webkit-tap-highlight-color: transparent;
      }
      .lens-cat-tab { color: rgba(255, 255, 255, 0.30) !important; transition: color 0.2s ease; }
      .lens-cat-tab.active { color: rgba(255, 255, 255, 0.92) !important; }
      .lens-cat-tab:active { color: rgba(255, 255, 255, 0.75) !important; }

      @media (prefers-reduced-motion: reduce) {
        .lens-tab-btn, .lens-tab-btn::before, .lens-tab-btn::after,
        .lens-open-tension::before, .lens-open-tension span,
        .lens-open-tension .lens-open-bar { transition: none; }
        .lens-cat-pill, .lens-cat-tab { transition: none; }
      }
    `,
      }}
    />
  );
}
