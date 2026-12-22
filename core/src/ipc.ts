import { createHash } from "node:crypto";

/** Convert filesystem-style IPC paths to named pipes on Windows. Unix and macOS keep socket files. */
export function normalizeIpcEndpoint(path: string): string {
  if (process.platform !== "win32" || path.startsWith("\\\\.\\pipe\\")) return path;
  const id = createHash("sha256").update(path).digest("hex").slice(0, 24);
  return `\\\\.\\pipe\\herdr-${id}`;
}
