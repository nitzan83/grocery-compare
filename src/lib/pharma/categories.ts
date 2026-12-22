export const PHARMA_CATEGORY_CHIPS = [
  { id: "diapers", label: "חיתולים", query: "חיתולים" },
  { id: "formula", label: 'תמ"ל / מטרנה', query: "מטרנה" },
  { id: "wipes", label: "מגבונים", query: "מגבונים" },
  { id: "shampoo", label: "שמפו ורחצה", query: "שמפו" },
  { id: "toothpaste", label: "משחת שיניים", query: "משחת שיניים" },
  { id: "baby-care", label: "טיפוח תינוק", query: "תינוק" },
] as const;

export type PharmaCategoryId = (typeof PHARMA_CATEGORY_CHIPS)[number]["id"];
