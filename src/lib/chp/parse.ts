import * as cheerio from "cheerio";
import type { ChpBranchPrice } from "./types";

export type ParsedChpComparePage = {
  productName: string | null;
  notFound: boolean;
  branches: ChpBranchPrice[];
};

function cleanText(value: string): string {
  return value
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type CssRule = {
  selector: string;
  display: string;
  specificity: [number, number, number];
  order: number;
};

function selectorSpecificity(selector: string): [number, number, number] {
  const ids = (selector.match(/#/g) ?? []).length;
  const attrs = (selector.match(/\[/g) ?? []).length + (selector.match(/\./g) ?? []).length;
  const withoutIdsClassesAttrs = selector
    .replace(/\[[^\]]*\]/g, "")
    .replace(/#[\w-]+/g, "")
    .replace(/\.[\w-]+/g, "");
  const tags = (withoutIdsClassesAttrs.match(/[a-zA-Z][\w-]*/g) ?? []).length;
  return [ids, attrs, tags];
}

function compareSpecificity(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function applyChpVisibility($: cheerio.CheerioAPI): void {
  const rules: CssRule[] = [];
  let order = 0;
  $("style").each((_, el) => {
    const css = $(el).text();
    const re = /([^{}]+)\{([^}]*)\}/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(css))) {
      const displayMatch = match[2].match(/display\s*:\s*([a-z-]+)/i);
      if (!displayMatch) continue;
      for (const selector of match[1].split(",")) {
        const trimmed = selector.trim();
        if (!trimmed) continue;
        rules.push({
          selector: trimmed,
          display: displayMatch[1].toLowerCase(),
          specificity: selectorSpecificity(trimmed),
          order: order,
        });
        order += 1;
      }
    }
  });
  if (rules.length === 0) return;

  const winners = new Map<unknown, CssRule>();
  for (const rule of rules) {
    try {
      $(rule.selector).each((_, el) => {
        const previous = winners.get(el);
        if (
          !previous ||
          compareSpecificity(rule.specificity, previous.specificity) > 0 ||
          (compareSpecificity(rule.specificity, previous.specificity) === 0 && rule.order >= previous.order)
        ) {
          winners.set(el, rule);
        }
      });
    } catch {
      /* ignore selectors cheerio cannot apply */
    }
  }
  for (const [el, rule] of winners) {
    if (rule.display === "none") $(el as never).remove();
  }
}

function decodePromo(value: string): string {
  return cleanText(
    value
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/<br\s*\/?>/gi, " · ")
      .replace(/&nbsp;/gi, " "),
  );
}

export function parsePrice(raw: string): number | null {
  const cleaned = cleanText(raw).replace(/[^\d.,-]/g, "").replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function headerTexts($: cheerio.CheerioAPI, table: Parameters<cheerio.CheerioAPI>[0]): string[] {
  return $(table)
    .find("th")
    .map((_, el) => cleanText($(el).text()))
    .get();
}

function isOnlineTable(
  $: cheerio.CheerioAPI,
  table: Parameters<cheerio.CheerioAPI>[0],
  headers: string[],
): boolean {
  const node = $(table);
  const className = node.attr("class") ?? "";
  if (/online/i.test(className) || /results-table-online/.test(className)) return true;
  if (headers.some((header) => header.includes("אתר אינטרנט") || header.includes("אתרי אינטרנט"))) {
    return true;
  }
  const heading = cleanText(node.prevAll("h4,h3,h2").first().text());
  return heading.includes("אינטרנט") || heading.includes("אתרי אינטרנט");
}

function isPhysicalTable(headers: string[]): boolean {
  return (
    headers.includes("רשת") &&
    headers.includes("שם החנות") &&
    headers.includes("כתובת החנות") &&
    headers.includes("מחיר")
  );
}

function promoFromCell(cell: {
  find: (selector: string) => { first: () => { attr: (name: string) => string | undefined; text: () => string } };
  text: () => string;
}): {
  promoText: string | null;
  promoPrice: number | null;
} {
  const button = cell.find("button, .btn-discount").first();
  const desc = button.attr("data-discount-desc") ?? "";
  const title = button.attr("title") ?? "";
  const buttonText = cleanText(button.text());
  const cellText = cleanText(cell.text());
  const parts = [desc, title, buttonText, cellText]
    .map((part) => decodePromo(part))
    .filter((part) => part && part !== "*");
  const promoText = parts[0] ?? null;
  const promoPrice = parsePrice(buttonText);
  if (!promoText && promoPrice == null) return { promoText: null, promoPrice: null };
  return { promoText, promoPrice };
}

export function parseChpCompareHtml(html: string): ParsedChpComparePage {
  if (!html || !html.trim()) {
    return { productName: null, notFound: false, branches: [] };
  }
  const $ = cheerio.load(html);
  applyChpVisibility($);
  const hiddenName = cleanText($("#displayed_product_name_and_contents").attr("value") ?? "");
  const heading = cleanText($("h3").first().clone().children().remove().end().text());
  const productName = hiddenName || heading || null;
  const notFound = /המוצר שחיפשתם לא נמצא/.test(html) || /המוצר שחיפשתם לא נמצא/.test($("body").text());

  const branches: ChpBranchPrice[] = [];
  $("table").each((_, table) => {
    const headers = headerTexts($, table);
    if (isOnlineTable($, table, headers) || !isPhysicalTable(headers)) return;
    $(table)
      .find("tr")
      .each((__, row) => {
        const cells = $(row).children("td");
        if (cells.length < 5) return;
        const chainName = cleanText(cells.eq(0).text());
        const branchName = cleanText(cells.eq(1).text());
        const branchAddress = cleanText(cells.eq(2).text());
        const price = parsePrice(cells.eq(4).text());
        if (!chainName || !branchName || price == null) return;
        const promo = promoFromCell(cells.eq(3));
        branches.push({
          chainName,
          branchName,
          branchAddress,
          price,
          promoText: promo.promoText,
          promoPrice: promo.promoPrice,
        });
      });
  });

  return { productName, notFound, branches };
}

export function parseChpAddressId(id: string): { cityId: string; streetId: string } | null {
  const match = id.trim().match(/^(\d+)_(\d+)$/);
  if (!match) return null;
  return { cityId: match[1], streetId: match[2] };
}
