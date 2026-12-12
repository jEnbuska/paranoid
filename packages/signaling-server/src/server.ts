import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { constants } from "node:os";
import { Server } from "socket.io";
import { handleHttpRequest } from "./http-handler.ts";
import { handleDisconnect } from "./handlers/disconnect.ts";
import { handleDone } from "./handlers/done.ts";
import { handleCreate } from "./handlers/create.ts";
import { handleEnter } from "./handlers/enter.ts";
import { handleJoin } from "./handlers/join.ts";
import { handleClose } from "./handlers/close.ts";
import { handleDescription } from "./handlers/description.ts";
import { handleCandidate } from "./handlers/candidate.ts";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "shared-lib/types";
import type { ServerSocket } from "./types.ts";

const port = Number(process.env.PORT || 8181);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error(`Invalid PORT: ${process.env.PORT}`);
}
/** Address to listen on: unset means every interface */
const host = process.env.HOST || undefined;
/** Browser origins allowed to connect: the Vite dev and preview servers by default */
const corsOrigins = (
  process.env.CORS_ORIGINS || "http://localhost:5173,http://localhost:4173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const httpServer = createServer(handleHttpRequest);
const io = new Server<ClientToServerEvents<false>, ServerToClientEvents<false>>(
  httpServer,
  // HTTP long-polling uses GET and POST. The client sends no cookies, so no credentials.
  { cors: { origin: corsOrigins, methods: ["GET", "POST"] } },
);

httpServer.listen(port, host, () => {
  // The port it got, when PORT is 0
  const { address, port: actualPort } = httpServer.address() as AddressInfo;
  console.log(
    `Signaling server listening on port ${actualPort} (${host ? address : "every interface"}), allowing ${corsOrigins.join(", ")}`,
  );
});

let closing = false;
/** Disconnects every socket, closes the HTTP server and exits */
function shutDown(signal: NodeJS.Signals) {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, closing the signaling server`);
  io.close((error) => {
    if (error) console.error(error);
    // The code a shell reports for a process the signal ended
    process.exit(error ? 1 : 128 + constants.signals[signal]);
  });
}
process.once("SIGINT", shutDown);
process.once("SIGTERM", shutDown);

io.on("connection", (socket) => {
  const socketId = socket.id;
  console.log("connected", socketId);

  /** Binds the handler to this socket and logs errors instead of crashing the server */
  function bindSocket<Args extends any[]>(
    handler: (socket: ServerSocket, ...args: Args) => void,
  ) {
    return (...args: Args) => {
      try {
        handler(socket, ...args);
      } catch (error) {
        console.error(error);
      }
    };
  }

  socket
    .on("disconnect", (reason) => {
      console.log("disconnected", socketId, reason);
      handleDisconnect(socket);
    })
    .on("CREATE", bindSocket(handleCreate))
    .on("ENTER", bindSocket(handleEnter))
    .on("JOIN", bindSocket(handleJoin))
    .on("DESCRIPTION", bindSocket(handleDescription))
    .on("CANDIDATE", bindSocket(handleCandidate))
    .on("DONE", bindSocket(handleDone))
    .on("CLOSE", bindSocket(handleClose));
});
