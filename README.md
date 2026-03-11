# WhatsApp Backend

Node.js backend service for sending WhatsApp messages through a locally authenticated WhatsApp Web session. The service exposes a REST API, streams QR login codes in real time over Socket.IO, persists sessions across restarts, and serializes outbound message delivery through a bounded queue.

## Features

- REST API for WhatsApp status and message sending
- QR-based WhatsApp login flow
- Real-time QR delivery over Socket.IO
- Session persistence with `LocalAuth`
- Automatic reconnect with backoff
- Request validation with `zod`
- Centralized JSON error handling
- Structured logging with `pino`
- Rate limiting with `express-rate-limit`
- Configurable message queue concurrency

## Tech Stack

- Node.js
- Express
- Socket.IO
- `whatsapp-web.js`
- `pino`
- `zod`

## Requirements

Before running the project, make sure the local machine has:

1. Node.js `20+`
2. npm `10+`
3. A desktop environment capable of running Chromium / Chrome used by `whatsapp-web.js`
4. A WhatsApp account available on a mobile device for QR scan login

## Installation

Clone or open the project, then install dependencies:

```bash
npm install
```

If your environment shows deprecation warnings from transitive `whatsapp-web.js` dependencies, that is currently expected. Those warnings come from upstream packages, not from this application code.

On Windows, if Puppeteer tries to download Chrome during `npm install` and fails, set the environment variable below in the same terminal before running the install:

```powershell
$env:PUPPETEER_SKIP_DOWNLOAD="true"
npm install
```

## Environment Setup

Create a `.env` file in the project root:

```bash
cp .env.example .env
```

Or on Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Default `.env.example` values:

```env
NODE_ENV=development
PORT=3000
API_PREFIX=/api/v1
ALLOWED_ORIGINS=*
LOG_LEVEL=info
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=60
MESSAGE_QUEUE_CONCURRENCY=1
MESSAGE_QUEUE_MAX_SIZE=1000
WHATSAPP_CLIENT_ID=primary
WHATSAPP_AUTH_PATH=.wwebjs_auth
WHATSAPP_WEB_VERSION_CACHE=true
RECONNECT_INITIAL_DELAY_MS=5000
RECONNECT_MAX_DELAY_MS=30000
```

## Running The Server

Development mode:

```bash
npm run dev
```

Production mode:

```bash
npm start
```

Run tests:

```bash
npm test
```

By default the server starts on:

```text
http://localhost:3000
```

Quick start after the server is up:

1. Call `POST /api/v1/auth/login`
2. Fetch the QR from `GET /api/v1/auth/qr`
3. Scan the QR with WhatsApp on your phone
4. Wait until `GET /api/v1/auth/status` shows `ready: true`
5. Send messages with `POST /api/v1/messages`

## WhatsApp Authentication Flow

The login flow works like this:

1. Start the backend.
2. Call `POST /api/v1/auth/login` or connect to Socket.IO immediately after startup.
3. The backend initializes the WhatsApp client.
4. If no valid persisted session exists, WhatsApp emits a QR token.
5. The backend converts the QR token into a base64 image.
6. The QR is pushed in real time through Socket.IO with event `whatsapp:qr`.
7. Scan the QR with the WhatsApp mobile app.
8. After successful authentication, the client reaches `ready` state.

Session persistence is handled by `LocalAuth`, so the QR usually does not need to be scanned again after restart unless the session becomes invalid.

## Socket.IO Usage

Connect a client to:

```text
http://localhost:3000
```

Events emitted by the backend:

- `whatsapp:status`
- `whatsapp:qr`
- `whatsapp:ready`

Example client:

```js
import { io } from "socket.io-client";

const socket = io("http://localhost:3000");

socket.on("whatsapp:status", (payload) => {
  console.log("status:", payload);
});

socket.on("whatsapp:qr", (payload) => {
  console.log("qr:", payload);
  document.getElementById("qr").src = payload.image;
});

socket.on("whatsapp:ready", (payload) => {
  console.log("ready:", payload);
});
```

## API Endpoints

### `GET /`

Returns a simple API status response.

### `GET /health`

Returns service health and current WhatsApp state.

Note: this endpoint returns `503` until the WhatsApp client is fully ready.

Example:

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "whatsapp": {
      "status": "ready",
      "ready": true,
      "authenticated": true
    }
  }
}
```

### `POST /api/v1/auth/login`

Starts or reuses the WhatsApp login flow.

Example request:

```bash
curl -X POST http://localhost:3000/api/v1/auth/login
```

Example response:

```json
{
  "success": true,
  "message": "WhatsApp login flow initialized.",
  "data": {
    "status": "awaiting_qr_scan",
    "authenticated": false,
    "ready": false,
    "qrAvailable": true,
    "qr": {
      "image": "data:image/png;base64,...",
      "generatedAt": "2026-03-10T08:00:00.000Z"
    }
  }
}
```

### `GET /api/v1/auth/status`

Returns current WhatsApp connection state and queue statistics.

Example request:

```bash
curl http://localhost:3000/api/v1/auth/status
```

### `GET /api/v1/auth/qr`

Example request:

```bash
curl.exe "http://localhost:3000/api/v1/auth/qr?format=png" -o qr.png
start qr.png
```

Returns the latest QR image if one is currently active.

Example response:

```json
{
  "success": true,
  "data": {
    "image": "data:image/png;base64,...",
    "generatedAt": "2026-03-10T08:00:00.000Z"
  }
}
```

### `POST /api/v1/messages`

Sends a WhatsApp message through the active session.

Request body:

```json
{
  "phoneNumber": "8801XXXXXXXXX",
  "message": "Message from backend"
}
```

Example success response:

```json
{
  "success": true,
  "message": "Message sent successfully.",
  "data": {
    "messageId": "true_1234567890",
    "to": "8801XXXXXXXXX@c.us",
    "queuedAt": "2026-03-10T08:00:00.000Z",
    "sentAt": "2026-03-10T08:00:01.000Z"
  }
}
```

PowerShell example:

```powershell
curl -Method POST "http://localhost:3000/api/v1/messages" `
  -ContentType "application/json" `
  -Body '{"phoneNumber":"8801XXXXXXXXX","message":"Hello from Windows"}'
```

## Validation And Error Responses

Validation is enforced before message sending.

Typical failure responses:

- `400` invalid payload
- `404` QR not available
- `429` rate limit exceeded
- `429` queue full
- `503` WhatsApp session not ready
- `500` unexpected server failure

Example error response:

```json
{
  "success": false,
  "message": "WhatsApp session is not ready."
}
```

## Concurrency And Queueing

Outbound message requests are processed through an internal FIFO queue.

- Queue concurrency is controlled by `MESSAGE_QUEUE_CONCURRENCY`
- Queue capacity is controlled by `MESSAGE_QUEUE_MAX_SIZE`
- When the queue is full, the API returns `429`
- When the session is unavailable, the API returns `503`

This avoids uncontrolled parallel sends and makes behavior predictable under load.

## Logging

The service uses structured JSON logging through `pino`.

Log level is controlled by:

```env
LOG_LEVEL=info
```

## Rate Limiting

Global API rate limiting is enabled.

Settings:

```env
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=60
```

## Production Notes

- Keep `.wwebjs_auth` persisted between restarts.
- Run the service on a machine with stable access to Chromium.
- Put the API behind a reverse proxy for TLS in production.
- Restrict `ALLOWED_ORIGINS` instead of using `*` in production.
- Monitor reconnect loops and WhatsApp session health.
- Use a process manager such as PM2, Docker, or systemd in deployment.

## Troubleshooting

### `Route not found: GET /`

The root route now exists and should return a simple API status response. If it does not, restart the server and verify the latest code is running.

### QR is not returned

- Call `POST /api/v1/auth/login`
- Check Socket.IO event `whatsapp:qr`
- Verify no valid prior session already exists
- Check server logs for `auth_failure` or disconnect events

### `WhatsApp session is not ready`

The client is not yet authenticated or not fully ready. Complete QR login and wait for status `ready: true`.

### Reconnect loop

If status remains `reconnecting`, inspect the local browser environment, persisted session files, and WhatsApp account state.
