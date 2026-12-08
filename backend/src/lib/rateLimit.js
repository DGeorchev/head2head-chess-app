'use strict';

/**
 * Socket.IO middleware (socket.use) that drops events once a socket exceeds
 * `max` events per `windowMs`. Fixed-window counter: cheap and good enough here.
 */
function createRateLimiter({ max, windowMs }) {
  return function attach(socket) {
    let windowStart = Date.now();
    let count = 0;

    socket.use((packet, next) => {
      const now = Date.now();
      if (now - windowStart >= windowMs) {
        windowStart = now;
        count = 0;
      }
      count += 1;
      if (count > max) {
        return next(new Error('Rate limit exceeded. Slow down.'));
      }
      return next();
    });
  };
}

module.exports = { createRateLimiter };
