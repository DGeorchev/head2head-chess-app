'use strict';

// Socket.IO middleware that rejects events once a socket sends more than `max`
// of them within `windowMs`. A simple fixed window is enough here.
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
