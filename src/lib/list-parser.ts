export type ParsedListLine = {
  rawLine: string;
  query: string;
  quantity: number;
};

export const SAMPLE_SHOPPING_LIST = `2 חלב 3% תנובה
קוטג' 5%
ביצים L
במבה אוסם
לחם אחיד פרוס`;

const MAX_QTY = 99;
const HEBREW_QTY: Record<string, number> = {
  אחד: 1,
  אחת: 1,
  שני: 2,
  שתי: 2,
  שניים: 2,
  שתים: 2,
  שתיים: 2,
  שלוש: 3,
  שלושה: 3,
  שלושת: 3,
  ארבע: 4,
  ארבעה: 4,
  ארבעת: 4,
  חמש: 5,
  חמישה: 5,
  חמשת: 5,
  שש: 6,
  שישה: 6,
  ששת: 6,
  שבע: 7,
  שבעה: 7,
  שבעת: 7,
  שמונה: 8,
  שמונת: 8,
  תשע: 9,
  תשעה: 9,
  תשעת: 9,
  עשר: 10,
  עשרה: 10,
  עשרת: 10,
};

const HEBREW_QTY_WORDS = Object.keys(HEBREW_QTY)
  .sort((a, b) => b.length - a.length)
  .join("|");

const COUNT_UNIT = String.raw`(?:יח(?:ידות|ידה|['׳ʼ])?|pcs|pc)`;
const WEIGHT_OR_VOLUME = String.raw`(?:ק["״]?ג|קילוגרם|קילו|גרם|גר['׳]?|ג['׳]|ליטר|ל['׳]|מ["״]?ל|מיליליטר|מל|ml|kg|g|l)`;
const FAT_PERCENT = String.raw`\d+(?:[.,]\d+)?\s*%`;

const WHATSAPP_PREFIXES = [
  /^\s*\[[^\]]{1,40}\]\s*[^:]{1,60}:\s*/u,
  /^\s*\d{1,2}[./-]\d{1,2}[./-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*[-–]\s*[^:]{1,60}:\s*/u,
  /^\s*\d{1,2}:\d{2}(?::\d{2})?,\s*\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s*[-–]\s*[^:]{1,60}:\s*/u,
  /^\s*\d{1,2}:\d{2}(?::\d{2})?\s*[-–]\s*/u,
];

const CHECKBOXES =
  /^(?:☐|☑|✅|✔|✓|▢|□|\[\s*[xX✓✔]?\s*\]|\(\s*[xX✓✔]?\s*\))\s*/u;

function clampQty(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_QTY, Math.max(1, Math.round(value)));
}

function stripInvisible(value: string): string {
  return value
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\u00A0/g, " ");
}

function stripEmojis(value: string): string {
  return value.replace(/\p{Extended_Pictographic}/gu, " ").replace(/\uFE0F/g, "");
}

function stripWhatsAppPrefix(value: string): string {
  let next = value;
  for (const pattern of WHATSAPP_PREFIXES) {
    next = next.replace(pattern, "");
  }
  return next;
}

function stripListMarkers(value: string): string {
  let next = value.trim();
  next = next.replace(CHECKBOXES, "");
  next = next.replace(/^[-–—*•·▪►]+\s+/u, "");
  next = next.replace(/^\d{1,2}[.)]\s+/u, "");
  next = next.replace(CHECKBOXES, "");
  return next.trim();
}

function cleanLine(raw: string): string {
  let next = stripInvisible(raw).trim();
  next = stripWhatsAppPrefix(next);
  next = stripEmojis(next);
  next = stripListMarkers(next);
  return next.replace(/\s+/g, " ").trim();
}

function looksLikeMeasure(rest: string): boolean {
  const trimmed = rest.trim();
  if (!trimmed) return false;
  if (new RegExp(`^${FAT_PERCENT}`, "u").test(trimmed)) return true;
  if (new RegExp(`^${WEIGHT_OR_VOLUME}(?:\\s|$)`, "iu").test(trimmed)) return true;
  return false;
}

function takeTrailingQuantity(line: string): { rest: string; quantity: number } | null {
  const patterns = [
    new RegExp(String.raw`^(.*\S)\s*[x×*]\s*(\d{1,2})\s*$`, "iu"),
    /^(.*\S)\s*\((\d{1,2})\)\s*$/u,
    new RegExp(String.raw`^(.*\S)\s+(\d{1,2})\s*${COUNT_UNIT}\s*$`, "iu"),
  ];
  for (const pattern of patterns) {
    const match = line.match(pattern);
    if (!match) continue;
    const rest = match[1].trim();
    if (!rest || looksLikeMeasure(rest)) continue;
    return { rest, quantity: clampQty(Number(match[2])) };
  }
  return null;
}

function takeLeadingQuantity(line: string): { rest: string; quantity: number } | null {
  const hebrew = line.match(new RegExp(`^(${HEBREW_QTY_WORDS})\\s+(.+)$`, "u"));
  if (hebrew) {
    return { rest: hebrew[2].trim(), quantity: HEBREW_QTY[hebrew[1]] ?? 1 };
  }

  const counted = line.match(
    new RegExp(String.raw`^(\d{1,2})\s*(?:[x×*]\s*|${COUNT_UNIT}\s+)(.+)$`, "iu"),
  );
  if (counted) {
    return { rest: counted[2].trim(), quantity: clampQty(Number(counted[1])) };
  }

  const leading = line.match(/^(\d{1,2})\s+(.+)$/u);
  if (leading && !looksLikeMeasure(leading[2]) && !new RegExp(`^${FAT_PERCENT}`).test(line)) {
    return { rest: leading[2].trim(), quantity: clampQty(Number(leading[1])) };
  }

  return null;
}

export function parseLineQuantity(line: string): { query: string; quantity: number } {
  const cleaned = cleanLine(line);
  if (!cleaned) return { query: "", quantity: 1 };

  const trailing = takeTrailingQuantity(cleaned);
  if (trailing?.rest) {
    return { query: trailing.rest, quantity: trailing.quantity };
  }

  const leading = takeLeadingQuantity(cleaned);
  if (leading?.rest) {
    return { query: leading.rest, quantity: leading.quantity };
  }

  return { query: cleaned, quantity: 1 };
}

function splitCandidateLines(text: string): string[] {
  const normalized = stripInvisible(text).replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  const rows = normalized
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean);

  const parts: string[] = [];
  for (const row of rows) {
    const withoutPrefix = stripWhatsAppPrefix(row).trim() || row;
    const commaParts = withoutPrefix
      .split(/[,،;]+/u)
      .map((part) => part.trim())
      .filter(Boolean);
    if (commaParts.length >= 2) {
      parts.push(...commaParts);
    } else {
      parts.push(withoutPrefix);
    }
  }
  return parts;
}

export function parseShoppingList(text: string): ParsedListLine[] {
  const lines: ParsedListLine[] = [];
  for (const rawLine of splitCandidateLines(text)) {
    const parsed = parseLineQuantity(rawLine);
    if (!parsed.query) continue;
    lines.push({
      rawLine: rawLine.trim(),
      query: parsed.query,
      quantity: parsed.quantity,
    });
  }
  return lines;
}
