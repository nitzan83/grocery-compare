import { describe, expect, it } from "vitest";
import {
  FILL_RECOMMENDED_PILL,
  detectFillDevice,
  recommendedFillHint,
  recommendedFillTab,
} from "../src/lib/fill-recommend";

const desktopChrome =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const desktopEdge =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const iphoneSafari =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const androidChrome =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

describe("fill-cart device recommendation", () => {
  it("recommends the Chrome extension on desktop Chromium", () => {
    const flags = detectFillDevice({ userAgent: desktopChrome });
    expect(flags.mobile).toBe(false);
    expect(flags.chromiumDesktop).toBe(true);
    expect(recommendedFillTab(flags)).toBe("desktop");
    expect(recommendedFillHint("desktop")).toBe("תוסף Chrome — מילוי אוטומטי");
    expect(detectFillDevice({ userAgent: desktopEdge }).chromiumDesktop).toBe(true);
  });

  it("recommends zero-install Mobile Express on iPhone and Android", () => {
    const iphone = detectFillDevice({ userAgent: iphoneSafari });
    expect(iphone.ios).toBe(true);
    expect(iphone.mobile).toBe(true);
    expect(recommendedFillTab(iphone)).toBe("express");
    expect(recommendedFillHint("express")).toBe("בלי התקנות — הכי מהיר");

    const android = detectFillDevice({ userAgent: androidChrome });
    expect(android.mobile).toBe(true);
    expect(recommendedFillTab(android)).toBe("express");
    expect(FILL_RECOMMENDED_PILL).toBe("מומלץ למכשיר שלך");
  });
});
