export const COUPLE_LIST_TOKEN_RE = /^[a-zA-Z0-9_-]{12,48}$/;

export function isValidCoupleListToken(token: string | null | undefined): token is string {
  return typeof token === "string" && COUPLE_LIST_TOKEN_RE.test(token);
}
