const assert = require('node:assert/strict');
const fs = require('fs');
const test = require('node:test');

const whatsappService = require('../src/services/whatsappService');

const ORIGINAL_ENV = {
  WHATSAPP_CHROME_EXECUTABLE_PATH: process.env.WHATSAPP_CHROME_EXECUTABLE_PATH,
  PUPPETEER_EXECUTABLE_PATH: process.env.PUPPETEER_EXECUTABLE_PATH,
  CHROME_PATH: process.env.CHROME_PATH
};

const originalExistsSync = fs.existsSync;

test.afterEach(() => {
  process.env.WHATSAPP_CHROME_EXECUTABLE_PATH = ORIGINAL_ENV.WHATSAPP_CHROME_EXECUTABLE_PATH;
  process.env.PUPPETEER_EXECUTABLE_PATH = ORIGINAL_ENV.PUPPETEER_EXECUTABLE_PATH;
  process.env.CHROME_PATH = ORIGINAL_ENV.CHROME_PATH;
  fs.existsSync = originalExistsSync;
});

test('getChromeExecutablePath prioritizes WHATSAPP_CHROME_EXECUTABLE_PATH when it exists', () => {
  const executablePath = '/mock/chrome/path';
  process.env.WHATSAPP_CHROME_EXECUTABLE_PATH = executablePath;
  process.env.PUPPETEER_EXECUTABLE_PATH = '';
  process.env.CHROME_PATH = '';

  fs.existsSync = (targetPath) => targetPath === executablePath;

  assert.equal(whatsappService.getChromeExecutablePath(), executablePath);
});

test('getChromeExecutablePath returns empty string when no executable path exists', () => {
  process.env.WHATSAPP_CHROME_EXECUTABLE_PATH = '/missing/chrome/path';
  process.env.PUPPETEER_EXECUTABLE_PATH = '';
  process.env.CHROME_PATH = '';

  fs.existsSync = () => false;

  assert.equal(whatsappService.getChromeExecutablePath(), '');
});
