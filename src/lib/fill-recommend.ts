import { isIosDevice } from "@/lib/mobile-fill";

export type FillModalTab = "desktop" | "ios" | "express" | "remote" | "ai";

export const FILL_RECOMMENDED_PILL = "מומלץ למכשיר שלך";

export type FillDeviceFlags = {
  ios: boolean;
  crios: boolean;
  mobile: boolean;
  chromiumDesktop: boolean;
};

export function isChromiumDesktop(userAgent = "", mobile = false): boolean {
  if (mobile) return false;
  return /Chrome|Chromium|Edg|OPR/i.test(userAgent) && !/Firefox|FxiOS/i.test(userAgent);
}

export function detectFillDevice(input: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
} = {}): FillDeviceFlags {
  const userAgent = input.userAgent ?? "";
  const ios = isIosDevice(userAgent, input.platform ?? "", input.maxTouchPoints ?? 0);
  const mobile = ios || /Android|Mobile/i.test(userAgent);
  return {
    ios,
    crios: /CriOS/i.test(userAgent) && ios,
    mobile,
    chromiumDesktop: isChromiumDesktop(userAgent, mobile),
  };
}

export function recommendedFillTab(flags: Pick<FillDeviceFlags, "mobile">): FillModalTab {
  return flags.mobile ? "express" : "desktop";
}

export function recommendedFillHint(tab: FillModalTab): string | null {
  if (tab === "express") return "בלי התקנות — הכי מהיר";
  if (tab === "desktop") return "תוסף Chrome — מילוי אוטומטי";
  return null;
}
