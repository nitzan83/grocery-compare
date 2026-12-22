export const BASKET_HANDOFF_TOKEN_RE = /^[a-zA-Z0-9_-]{12,48}$/;

export function isValidBasketHandoffToken(token: string | null | undefined): token is string {
  return typeof token === "string" && BASKET_HANDOFF_TOKEN_RE.test(token);
}
