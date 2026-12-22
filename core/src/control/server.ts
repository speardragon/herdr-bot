import { connect, createServer, type Server, type Socket } from "node:net";
import { mkdirSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
import { log } from "../log.ts";
import { ndjsonSplitter } from "../herdr/socket.ts";
import { normalizeIpcEndpoint } from "../ipc.ts";
import { ControlError, parseControlRequest, type ControlResponse } from "./protocol.ts";

export type ControlHandler = (method: string, params: Record<string, unknown>) => Promise<unknown>;

export interface ControlServer {
  readonly socketPath: string;
  close(): Promise<void>;
}

const PROBE_TIMEOUT_MS = 300;

function isNamedPipe(path: string): boolean {
  return path.startsWith("\\\\.\\pipe\\");
}

function probeLiveSocket(socketPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(socketPath);
    let settled = false;
    const finish = (result: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => finish(false), PROBE_TIMEOUT_MS);
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function toResponse(id: string, error: unknown): ControlResponse {
  if (error instanceof ControlError) return { id, error: { code: error.code, message: error.message } };
  const message = error instanceof Error ? error.message : String(error);
  log("control", "handler crashed", message);
  return { id, error: { code: "internal", message } };
}

function serveConnection(socket: Socket, handler: ControlHandler): void {
  const write = (response: ControlResponse): void => {
    if (!socket.destroyed) socket.write(`${JSON.stringify(response)}\n`);
  };
  socket.on("data", ndjsonSplitter((line) => {
    const request = parseControlRequest(line);
    if (request == null) {
      write({ id: "?", error: { code: "invalid_params", message: "malformed request line" } });
      return;
    }
    handler(request.method, request.params).then(
      (result) => write({ id: request.id, result: result ?? null }),
      (error: unknown) => write(toResponse(request.id, error)),
    );
  }));
  socket.on("error", () => undefined);
}

export async function startControlServer(socketPath: string, handler: ControlHandler): Promise<ControlServer> {
  const endpoint = normalizeIpcEndpoint(socketPath);
  if (await probeLiveSocket(endpoint)) throw new ControlError("host_already_running", `another herdr-bot host owns ${endpoint}`);
  socketPath = endpoint;
  if (!isNamedPipe(socketPath)) {
    try {
      unlinkSync(socketPath);
    } catch {
      // no stale socket file
    }
    mkdirSync(dirname(socketPath), { recursive: true });
  }
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    serveConnection(socket, handler);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => resolve());
  });
  return {
    socketPath,
    close: () => new Promise((resolve) => {
      server.close(() => {
        if (!isNamedPipe(socketPath)) {
          try {
            unlinkSync(socketPath);
          } catch {
            // already removed
          }
        }
        resolve();
      });
      (server as Server & { closeAllConnections?: () => void }).closeAllConnections?.();
      for (const socket of sockets) socket.destroy();
      if (process.platform === "win32") setTimeout(resolve, 250).unref();
    }),
  };
}
