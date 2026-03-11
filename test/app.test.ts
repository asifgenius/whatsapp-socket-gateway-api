const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const app = require('../src/app');
const whatsappService = require('../src/services/whatsappService');

let server;
let baseUrl;

const originalSendMessage = whatsappService.sendMessage;
const originalGetPublicState = whatsappService.getPublicState;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await response.text();

  return {
    status: response.status,
    body: text ? JSON.parse(text) : null
  };
};

test.before(async () => {
  server = http.createServer(app);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.afterEach(() => {
  whatsappService.sendMessage = originalSendMessage;
  whatsappService.getPublicState = originalGetPublicState;
});

test.after(async () => {
  whatsappService.sendMessage = originalSendMessage;
  whatsappService.getPublicState = originalGetPublicState;

  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
});

test('GET / returns the API liveness payload', async () => {
  const response = await request('/');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    success: true,
    message: 'WhatsApp is running.'
  });
});

test('GET /health returns 503 when WhatsApp is not ready', async () => {
  whatsappService.getPublicState = () => ({
    status: 'idle',
    ready: false,
    authenticated: false,
    qrAvailable: false,
    currentQrImage: null,
    lastQrAt: null,
    lastReadyAt: null,
    lastDisconnectAt: null,
    reconnectAttempt: 0,
    queue: {
      size: 0,
      running: 0,
      concurrency: 1,
      maxSize: 1000
    }
  });

  const response = await request('/health');

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
  assert.equal(response.body.data.status, 'degraded');
});

test('GET /docs.json returns OpenAPI spec', async () => {
  const response = await request('/docs.json');

  assert.equal(response.status, 200);
  assert.equal(response.body.openapi, '3.0.3');
  assert.equal(response.body.info.title, 'WhatsApp Backend API');
});

test('POST /api/v1/messages sends a validated message payload', async () => {
  let capturedPayload;

  whatsappService.sendMessage = async (payload) => {
    capturedPayload = payload;

    return {
      messageId: 'wamid.123',
      to: '8801555123456@c.us',
      queuedAt: '2026-03-11T00:00:00.000Z',
      sentAt: '2026-03-11T00:00:01.000Z'
    };
  };

  const response = await request('/api/v1/messages', {
    method: 'POST',
    body: JSON.stringify({
      phoneNumber: ' 8801 555 123456 ',
      message: '  Hello from test  ',
      ignoredField: 'should be removed'
    })
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.message, 'Message sent successfully.');
  assert.deepEqual(capturedPayload, {
    phoneNumber: '8801 555 123456',
    message: 'Hello from test'
  });
});

test('POST /api/v1/messages returns 400 for invalid message payloads', async () => {
  const response = await request('/api/v1/messages', {
    method: 'POST',
    body: JSON.stringify({
      phoneNumber: '',
      message: ''
    })
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, 'Request validation failed.');
  assert.ok(Array.isArray(response.body.details));
  assert.equal(response.body.details.length, 2);
});
