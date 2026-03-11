const assert = require('node:assert/strict');
const test = require('node:test');

const createMessageQueue = require('../src/utils/messageQueue');

test('message queue enforces maxSize against running + queued tasks', async () => {
  const queue = createMessageQueue({
    concurrency: 1,
    maxSize: 2,
    logger: { debug: () => {} }
  });

  let releaseFirstTask;
  const firstTask = queue.add(
    () =>
      new Promise((resolve) => {
        releaseFirstTask = () => resolve('first');
      })
  );
  const secondTask = queue.add(async () => 'second');

  while (!releaseFirstTask) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  assert.throws(
    () => queue.add(async () => 'third'),
    (error) => error?.statusCode === 429 && error?.message === 'Message queue is full. Please retry later.'
  );

  assert.deepEqual(queue.getStats(), {
    concurrency: 1,
    running: 1,
    queued: 1,
    maxSize: 2
  });

  releaseFirstTask();
  await firstTask;
  await secondTask;
});
