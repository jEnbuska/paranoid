/**
 * Everything the signaling server serves is under `/api`, so a reverse proxy in
 * front of it can send `/api/*` to the server and every other path to the
 * client's static files.
 */
const API_PATH = "/api";

/**
 * socket.io's `path` option, which the server and the client must agree on.
 * socket.io's own default, `/socket.io`, under `/api`, so its requests still
 * read as socket.io's: the handshake is `/api/socket.io/?EIO=4&...`.
 */
export const SOCKET_IO_PATH = `${API_PATH}/socket.io`;

/** The signaling server's health check */
export const HEALTH_PATH = `${API_PATH}/healthz`;
