const AppError = require('../errors/AppError').default;

module.exports = ({ concurrency, maxSize, logger }) => {
  let running = 0;
  const pending = [];

  const process = () => {
    while (running < concurrency && pending.length > 0) {
      const item = pending.shift();
      running += 1;

      Promise.resolve()
        .then(() => item.task(item.enqueuedAt))
        .then(item.resolve)
        .catch(item.reject)
        .finally(() => {
          running -= 1;
          process();
        });
    }
  };

  const add = (task) => {
    if (pending.length + running >= maxSize) {
      throw new AppError('Message queue is full. Please retry later.', 429);
    }

    return new Promise((resolve, reject) => {
      pending.push({ task, resolve, reject, enqueuedAt: new Date() });
      logger.debug(
        {
          queueDepth: pending.length,
          running
        },
        'Task queued.'
      );
      process();
    });
  };

  const getStats = () => ({
    concurrency,
    running,
    queued: pending.length,
    maxSize
  });

  return {
    add,
    getStats
  };
};
