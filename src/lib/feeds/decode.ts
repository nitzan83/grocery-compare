import { gunzipSync, inflateRawSync } from "node:zlib";

function unzipFirstFile(buffer: Buffer): Buffer {
  // Minimal ZIP reader for Cerberus .gz files that are actually ZIP archives.
  if (buffer.length < 30 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new Error("Not a ZIP archive");
  }
  const method = buffer.readUInt16LE(8);
  const compressedSize = buffer.readUInt32LE(18);
  const nameLen = buffer.readUInt16LE(26);
  const extraLen = buffer.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  const compressed = buffer.subarray(start, start + compressedSize);
  if (method === 0) return Buffer.from(compressed);
  if (method === 8) return inflateRawSync(compressed);
  throw new Error(`Unsupported ZIP compression method ${method}`);
}

export function decodeFeedBuffer(buffer: Buffer): string {
  let payload = buffer;
  if (payload.length >= 2 && payload[0] === 0x1f && payload[1] === 0x8b) {
    payload = gunzipSync(payload);
  } else if (payload.length >= 4 && payload.readUInt32LE(0) === 0x04034b50) {
    payload = unzipFirstFile(payload);
  }

  const head = payload.subarray(0, 32).toString("latin1");
  if (head.startsWith("RNSMWARE") || payload.subarray(0, 8).toString("utf8").includes("RNSM")) {
    throw new Error("File is locked (RNSMWARE)");
  }

  if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
    return payload.subarray(2).toString("utf16le");
  }
  if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
    const swapped = Buffer.alloc(payload.length - 2);
    for (let i = 2; i + 1 < payload.length; i += 2) {
      swapped[i - 2] = payload[i + 1];
      swapped[i - 1] = payload[i];
    }
    return swapped.toString("utf16le");
  }
  if (payload.length >= 3 && payload[0] === 0xef && payload[1] === 0xbb && payload[2] === 0xbf) {
    return payload.subarray(3).toString("utf8");
  }
  return payload.toString("utf8");
}

export function isLockedName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.includes(".locked") || lower.includes("rnsmware");
}
