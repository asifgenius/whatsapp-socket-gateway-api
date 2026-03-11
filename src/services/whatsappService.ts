const fs = require('fs');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const { Client, LocalAuth } = require('whatsapp-web.js');

const logger = require('../config/logger');
const AppError = require('../errors/AppError');
const createMessageQueue = require('../utils/messageQueue');
const { toNumber, toBoolean } = require('../utils');
const {
  WINDOWS_CHROME_PATHS,
  MACOS_CHROME_PATHS,
  LINUX_CHROME_PATHS,
  MACOS_CACHE_CHROME_PATHS,
  LINUX_CACHE_CHROME_PATHS,
  WINDOWS_CACHE_CHROME_PATHS
} = require('../constants/constanst');

const stateListeners = new Set<(state: any) => void>();
let WhatsAppClient = Client;
let WhatsAppLocalAuth = LocalAuth;
let client = null;
let io = null;
let reconnectTimer = null;
let initializationPromise = null;
let shuttingDown = false;

let state = {
  status: 'idle',
  ready: false,
  authenticated: false,
  qrAvailable: false,
  currentQrImage: null,
  lastQrAt: null,
  lastReadyAt: null,
  lastDisconnectAt: null,
  reconnectAttempt: 0
};

const queue = createMessageQueue({
  concurrency: Math.max(1, toNumber(process.env.MESSAGE_QUEUE_CONCURRENCY, 1)),
  maxSize: Math.max(1, toNumber(process.env.MESSAGE_QUEUE_MAX_SIZE, 1000)),
  logger: logger.child({ module: 'message-queue' })
});

const attachIo = (socketServer) => {
  io = socketServer;
};

const init = async () => {
  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = startClient();

  try {
    await initializationPromise;
  } finally {
    initializationPromise = null;
  }
};

const startClient = async () => {
  clearReconnectTimer();
  setState({
    status: 'initializing',
    ready: false,
    qrAvailable: false,
    currentQrImage: null
  });

  const chromeExecutablePath = getChromeExecutablePath();
  if (!chromeExecutablePath) {
    throw new AppError(
      'Chrome executable not found. Install it with `npx puppeteer browsers install chrome` or set WHATSAPP_CHROME_EXECUTABLE_PATH.',
      500
    );
  }

  client = new WhatsAppClient({
    authStrategy: new WhatsAppLocalAuth({
      clientId: process.env.WHATSAPP_CLIENT_ID || 'primary',
      dataPath: process.env.WHATSAPP_AUTH_PATH || '.wwebjs_auth'
    }),
    webVersionCache: toBoolean(process.env.WHATSAPP_WEB_VERSION_CACHE, true)
      ? { type: 'local' }
      : { type: 'none' },
    puppeteer: chromeExecutablePath
      ? {
          executablePath: chromeExecutablePath
        }
      : undefined
  });

  registerEvents();
  await client.initialize();
  logger.info('WhatsApp client initialization triggered.');
};

const registerEvents = () => {
  client.on('qr', async (qr) => {
    try {
      const image = await QRCode.toDataURL(qr);
      const now = new Date().toISOString();

      setState({
        status: 'awaiting_qr_scan',
        qrAvailable: true,
        authenticated: false,
        ready: false,
        currentQrImage: image,
        lastQrAt: now
      });

      broadcast('whatsapp:qr', {
        image,
        generatedAt: now
      });

      logger.info('WhatsApp QR generated.');
    } catch (error) {
      logger.error({ err: error }, 'Failed to generate QR data URL.');
    }
  });

  client.on('authenticated', () => {
    setState({
      status: 'authenticated',
      authenticated: true,
      qrAvailable: false,
      currentQrImage: null
    });
    logger.info('WhatsApp client authenticated.');
  });

  client.on('ready', () => {
    setState({
      status: 'ready',
      ready: true,
      authenticated: true,
      qrAvailable: false,
      currentQrImage: null,
      lastReadyAt: new Date().toISOString(),
      reconnectAttempt: 0
    });
    broadcast('whatsapp:ready', getPublicState());
    logger.info('WhatsApp client is ready.');
  });

  client.on('auth_failure', async (message) => {
    setState({
      status: 'auth_failure',
      ready: false,
      authenticated: false,
      currentQrImage: null
    });
    logger.error({ message }, 'WhatsApp authentication failed.');
    await scheduleReconnect();
  });

  client.on('disconnected', async (reason) => {
    setState({
      status: 'disconnected',
      ready: false,
      authenticated: false,
      currentQrImage: null,
      lastDisconnectAt: new Date().toISOString()
    });
    logger.warn({ reason }, 'WhatsApp client disconnected.');
    await scheduleReconnect();
  });
};

const scheduleReconnect = async () => {
  if (shuttingDown) {
    return;
  }

  const nextAttempt = state.reconnectAttempt + 1;
  const delay = Math.min(
    Math.max(1000, toNumber(process.env.RECONNECT_INITIAL_DELAY_MS, 5000)) * 2 ** (nextAttempt - 1),
    Math.max(5000, toNumber(process.env.RECONNECT_MAX_DELAY_MS, 30000))
  );

  setState({
    status: 'reconnecting',
    reconnectAttempt: nextAttempt
  });

  clearReconnectTimer();
  reconnectTimer = setTimeout(async () => {
    try {
      await destroyClient();
      await init();
    } catch (error) {
      logger.error({ err: error, reconnectAttempt: nextAttempt }, 'Reconnect attempt failed.');
      await scheduleReconnect();
    }
  }, delay);

  logger.info({ reconnectAttempt: nextAttempt, delay }, 'Scheduled WhatsApp reconnect.');
};

const destroyClient = async () => {
  if (!client) {
    return;
  }

  try {
    await client.destroy();
    logger.info('WhatsApp client destroyed.');
  } catch (error) {
    logger.warn({ err: error }, 'Failed to destroy WhatsApp client cleanly.');
  } finally {
    client = null;
  }
};

const resetSession = async () => {
  clearReconnectTimer();
  await destroyClient();

  const sessionPath = getSessionPath();
  if (fs.existsSync(sessionPath)) {
    fs.rmSync(sessionPath, { recursive: true, force: true });
    logger.info({ sessionPath }, 'WhatsApp session removed.');
  }

  setState({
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

const sendMessage = async ({ phoneNumber, message }) =>
  queue.add(async (enqueuedAt) => {
    if (!state.ready || !client) {
      throw new AppError('WhatsApp session is not ready.', 503);
    }

    const chatId = normalizePhoneNumber(phoneNumber);
    const result = await client.sendMessage(chatId, message);
    const sentAt = new Date().toISOString();

    logger.info({ chatId, messageId: result.id?._serialized }, 'WhatsApp message sent.');

    return {
      messageId: result.id?._serialized || null,
      to: chatId,
      queuedAt: enqueuedAt.toISOString(),
      sentAt
    };
  });

const normalizePhoneNumber = (phoneNumber) => {
  const digits = String(phoneNumber).replace(/\D/g, '');

  if (!digits || digits.length < 8 || digits.length > 15) {
    throw new AppError('Invalid phone number format.', 400);
  }

  return `${digits}@c.us`;
};

const getPublicState = () => ({
  ...state,
  queue: queue.getStats()
});

const getQrPayload = () => {
  if (!state.currentQrImage) {
    throw new AppError('QR not available.', 404);
  }

  return {
    image: state.currentQrImage,
    generatedAt: state.lastQrAt
  };
};

const getQrImageBuffer = () => {
  const { image } = getQrPayload();
  const matches = image.match(/^data:image\/png;base64,(.+)$/);

  if (!matches) {
    throw new AppError('QR image format is invalid.', 500);
  }

  return Buffer.from(matches[1], 'base64');
};

const waitForLoginOutcome = async (timeoutMs = 15000) =>
  waitForState(
    (currentState) =>
      currentState.qrAvailable ||
      currentState.ready ||
      currentState.status === 'auth_failure' ||
      currentState.status === 'disconnected',
    timeoutMs
  );

const waitForQr = async (timeoutMs = 10000) => waitForState((currentState) => currentState.qrAvailable, timeoutMs);

const waitForState = (predicate, timeoutMs) => {
  if (predicate(state)) {
    return Promise.resolve(state);
  }

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      unsubscribe();
      resolve(state);
    }, timeoutMs);

    const unsubscribe = onStateChange((currentState) => {
      if (!predicate(currentState)) {
        return;
      }

      clearTimeout(timeout);
      unsubscribe();
      resolve(currentState);
    });
  });
};

const onStateChange = (listener) => {
  stateListeners.add(listener);

  return () => {
    stateListeners.delete(listener);
  };
};

const getSessionPath = () =>
  path.resolve(
    process.env.WHATSAPP_AUTH_PATH || '.wwebjs_auth',
    `session-${process.env.WHATSAPP_CLIENT_ID || 'primary'}`
  );

const getChromeExecutablePath = () => {
  const envPath =
    process.env.WHATSAPP_CHROME_EXECUTABLE_PATH || process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH;

  if (envPath) {
    return fs.existsSync(envPath) ? envPath : '';
  }

  const platformChromePaths =
    process.platform === 'win32'
      ? WINDOWS_CHROME_PATHS
      : process.platform === 'darwin'
        ? MACOS_CHROME_PATHS
        : LINUX_CHROME_PATHS;

  for (const chromePath of platformChromePaths) {
    if (fs.existsSync(chromePath)) {
      return chromePath;
    }
  }

  return getChromeExecutablePathFromPuppeteerCache();
};

const getChromeExecutablePathFromPuppeteerCache = () => {
  const puppeteerCacheDir = process.env.PUPPETEER_CACHE_DIR || path.join(os.homedir(), '.cache', 'puppeteer');
  const chromeCacheRoot = path.join(puppeteerCacheDir, 'chrome');

  if (!fs.existsSync(chromeCacheRoot)) {
    return '';
  }

  const cacheChromePaths =
    process.platform === 'win32'
      ? WINDOWS_CACHE_CHROME_PATHS
      : process.platform === 'darwin'
        ? MACOS_CACHE_CHROME_PATHS
        : LINUX_CACHE_CHROME_PATHS;

  const candidates = fs
    .readdirSync(chromeCacheRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const candidate of candidates) {
    for (const relativeExecutablePath of cacheChromePaths) {
      const executablePath = path.join(chromeCacheRoot, candidate, relativeExecutablePath);
      if (fs.existsSync(executablePath)) {
        return executablePath;
      }
    }
  }

  return '';
};

const setState = (patch) => {
  state = {
    ...state,
    ...patch
  };

  for (const listener of stateListeners) {
    listener(state);
  }

  broadcast('whatsapp:status', getPublicState());
};

const broadcast = (event, payload) => {
  if (io) {
    io.emit(event, payload);
  }
};

const shutdown = async () => {
  shuttingDown = true;
  clearReconnectTimer();
  await destroyClient();
};

const clearReconnectTimer = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
};

const __setWhatsAppImplementationForTests = ({ ClientImpl, LocalAuthImpl }: any = {}) => {
  if (ClientImpl) {
    WhatsAppClient = ClientImpl;
  }

  if (LocalAuthImpl) {
    WhatsAppLocalAuth = LocalAuthImpl;
  }
};

const __resetWhatsAppImplementationForTests = () => {
  WhatsAppClient = Client;
  WhatsAppLocalAuth = LocalAuth;
};

module.exports = {
  attachIo,
  init,
  startClient,
  registerEvents,
  scheduleReconnect,
  destroyClient,
  resetSession,
  sendMessage,
  normalizePhoneNumber,
  getPublicState,
  getQrPayload,
  getQrImageBuffer,
  waitForLoginOutcome,
  waitForQr,
  waitForState,
  onStateChange,
  getSessionPath,
  getChromeExecutablePath,
  setState,
  broadcast,
  shutdown,
  clearReconnectTimer,
  __setWhatsAppImplementationForTests,
  __resetWhatsAppImplementationForTests
};
