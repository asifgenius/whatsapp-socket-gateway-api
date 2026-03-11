const assert = require('node:assert/strict');
const test = require('node:test');

const { sendMessageSchema } = require('../src/validators/messageValidator');

test('sendMessageSchema accepts valid payloads and trims string values', () => {
  const result = sendMessageSchema.safeParse({
    phoneNumber: ' 8801555123456 ',
    message: ' test message payload '
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    phoneNumber: '8801555123456',
    message: 'test message payload'
  });
});

test('sendMessageSchema rejects blank message content', () => {
  const result = sendMessageSchema.safeParse({
    phoneNumber: '8801555123456',
    message: '   '
  });

  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].path[0], 'message');
});

test('sendMessageSchema rejects messages over 4096 characters', () => {
  const result = sendMessageSchema.safeParse({
    phoneNumber: '8801555123456',
    message: 'a'.repeat(4097)
  });

  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].path[0], 'message');
});
