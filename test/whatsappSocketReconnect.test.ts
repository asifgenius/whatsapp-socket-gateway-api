const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const http = require('node:http');
const test = require('node:test');

const { io: createSocketClient } = require('socket.io-client');

const createSocketServer = require('../src/socket/socket');
const whatsappService = require('../src/services/whatsappService');

class MockLocalAuth {
  constructor(options) {
    this.options = options;
  }
}

class MockClient extends EventEmitter {
  static instances = [];

  constructor(options) {
    super();
    this.options = options;
    this.destroyed = false;
    MockClient.instances.push(this);
  }

  async initialize() {}

  async destroy() {
    this.destroyed = true;
  }
}

const waitFor = async (predicate, timeoutMs = 500) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Condition timed out after ${timeoutMs}ms`);
    }

    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

const resetState = () => {
  whatsappService.setState({
    status: 'idle',
    ready: false,
    authenticated: false,
    qrAvailable: false,
    currentQrImage: null,
    lastQrAt: null,
    lastReadyAt: null,
    lastDisconnectAt: null,
    reconnectAttempt: 0
  });
};

test.beforeEach(async () => {
  MockClient.instances = [];
  process.env.WHATSAPP_CHROME_EXECUTABLE_PATH = process.execPath;
  process.env.RECONNECT_INITIAL_DELAY_MS = '10';
  process.env.RECONNECT_MAX_DELAY_MS = '10';
  whatsappService.__setWhatsAppImplementationForTests({
    ClientImpl: MockClient,
    LocalAuthImpl: MockLocalAuth
  });
  whatsappService.clearReconnectTimer();
  await whatsappService.destroyClient();
  resetState();
});

test.afterEach(async () => {
  whatsappService.clearReconnectTimer();
  await whatsappService.destroyClient();
  whatsappService.attachIo(null);
  whatsappService.__resetWhatsAppImplementationForTests();
  resetState();
});

test('emits QR payload in real time through Socket.IO when WhatsApp client emits qr event', async () => {
  const server = http.createServer();
  const io = createSocketServer(server, whatsappService);
  whatsappService.attachIo(io);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const socketClient = createSocketClient(`http://127.0.0.1:${port}`, {
    transports: ['websocket']
  });

  try {
    await once(socketClient, 'connect');
    await whatsappService.init();

    const qrPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for whatsapp:qr event')), 1000);

      socketClient.once('whatsapp:qr', (payload) => {
        clearTimeout(timeout);
        resolve(payload);
      });
    });

    MockClient.instances[0].emit('qr', 'mock-qr-token');
    const qrPayload = await qrPromise;

    assert.equal(typeof qrPayload.generatedAt, 'string');
    assert.match(qrPayload.image, /^data:image\/png;base64,/);
  } finally {
    socketClient.disconnect();
    await new Promise((resolve) => io.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  }
});

test('schedules reconnect and reinitializes mocked WhatsApp client after disconnection', async () => {
  await whatsappService.init();
  assert.equal(MockClient.instances.length, 1);

  const firstClient = MockClient.instances[0];
  firstClient.emit('disconnected', 'mock-disconnect');

  assert.equal(whatsappService.getPublicState().status, 'reconnecting');
  assert.equal(whatsappService.getPublicState().reconnectAttempt, 1);

  await waitFor(() => MockClient.instances.length === 2, 1000);
  assert.equal(firstClient.destroyed, true);
});
