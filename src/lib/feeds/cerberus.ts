import {
  extractCsrf,
  fetchBuffer,
  fetchText,
  fetchWithTimeout,
  HttpError,
  type CookieJar,
} from "./http";
import { classifyFileName, parsePublishedAt, parseStoreIdFromName } from "./filename";
import { isLockedName } from "./decode";
import type { RemoteFile } from "./types";

const BASE = "https://url.publishedprices.co.il";

export type CerberusSession = {
  jar: CookieJar;
  csrf: string;
};

export async function loginCerberus(username: string): Promise<CerberusSession> {
  const jar: CookieJar = new Map();
  const loginPage = await fetchText(`${BASE}/login`, { jar, timeoutMs: 25000 });
  const csrf = extractCsrf(loginPage.text);
  if (!csrf) throw new HttpError("Cerberus login page missing csrftoken", loginPage.status);

  const body = new URLSearchParams({
    username,
    password: "",
    csrftoken: csrf,
  });
  const loginResponse = await fetchWithTimeout(`${BASE}/login/user`, {
    method: "POST",
    jar,
    timeoutMs: 25000,
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (loginResponse.status !== 302 && loginResponse.status !== 200) {
    throw new HttpError(
      `Cerberus login failed for ${username}: HTTP ${loginResponse.status}`,
      loginResponse.status,
    );
  }
  if (loginResponse.status === 200) {
    const html = await loginResponse.text();
    if (html.includes("login") && !html.includes("/file")) {
      throw new HttpError(`Cerberus login rejected for ${username}`, 200);
    }
  }

  const filePage = await fetchText(`${BASE}/file`, { jar, timeoutMs: 25000 });
  const fileCsrf = extractCsrf(filePage.text);
  if (!fileCsrf) throw new HttpError("Cerberus file page missing csrftoken", filePage.status);
  return { jar, csrf: fileCsrf };
}

export async function listCerberusFiles(session: CerberusSession): Promise<{
  files: RemoteFile[];
  lockedCount: number;
}> {
  const body = new URLSearchParams({
    csrftoken: session.csrf,
    sEcho: "1",
    iColumns: "5",
    iDisplayStart: "0",
    iDisplayLength: "20000",
    cd: "/",
  });
  const response = await fetchWithTimeout(`${BASE}/file/json/dir`, {
    method: "POST",
    jar: session.jar,
    timeoutMs: 45000,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new HttpError(`Cerberus listing HTTP ${response.status}`, response.status);
  }
  const json = (await response.json()) as {
    aaData?: Array<{ name?: string; size?: number }>;
    error?: string;
  };
  if (json.error) throw new HttpError(`Cerberus listing error: ${json.error}`, response.status);

  const files: RemoteFile[] = [];
  let lockedCount = 0;
  for (const row of json.aaData ?? []) {
    const name = row.name ?? "";
    if (!name) continue;
    if (isLockedName(name)) {
      lockedCount += 1;
      continue;
    }
    const kind = classifyFileName(name);
    if (!kind) continue;
    files.push({
      name,
      url: `${BASE}/file/d/${encodeURIComponent(name)}`,
      kind,
      storeId: parseStoreIdFromName(name),
      publishedAt: parsePublishedAt(name),
      size: row.size,
    });
  }
  return { files, lockedCount };
}

export async function downloadCerberusFile(
  session: CerberusSession,
  file: RemoteFile,
): Promise<Buffer> {
  const { buffer } = await fetchBuffer(file.url, { jar: session.jar, timeoutMs: 60000 });
  return buffer;
}
