'use strict';

const { io } = require('socket.io-client');

const URL = process.env.SERVER_URL || 'http://127.0.0.1:3099';

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(URL, { transports: ['websocket'], reconnection: false });
    const timer = setTimeout(() => reject(new Error('connect timeout')), 4000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function once(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function match(nameA, nameB) {
  const a = await connect();
  const b = await connect();
  const joinedA = once(a, 'game:joined');
  const joinedB = once(b, 'game:joined');
  a.emit('queue:join', { playerId: nameA });
  b.emit('queue:join', { playerId: nameB });
  const [ja, jb] = await Promise.all([joinedA, joinedB]);
  const seats = [
    { socket: a, ...ja },
    { socket: b, ...jb },
  ];
  return {
    white: seats.find((seat) => seat.color === 'w'),
    black: seats.find((seat) => seat.color === 'b'),
  };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function testRejoin() {
  const { white, black } = await match('ReWhite', 'ReBlack');
  const dropped = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('opponent did not see the drop')), 4000);
    black.socket.on('game:state', (state) => {
      if (state.whiteConnected === false && state.blackConnected === true) {
        clearTimeout(timer);
        resolve(state);
      }
    });
  });
  white.socket.disconnect();
  const droppedState = await dropped;
  assert(droppedState.whiteReconnectBy > Date.now(), 'reconnect deadline is in the future');

  const again = await connect();
  const bad = once(again, 'error');
  again.emit('game:rejoin', { roomId: white.roomId, token: 'not-a-real-token' });
  const badResult = await bad;
  assert(/Could not rejoin/.test(badResult.message), `unexpected bad-token error: ${badResult.message}`);

  const restored = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('opponent did not see the rejoin')), 4000);
    black.socket.on('game:state', (state) => {
      if (state.whiteConnected === true && state.status === 'active') {
        clearTimeout(timer);
        resolve(state);
      }
    });
  });
  const rejoined = once(again, 'game:rejoined');
  again.emit('game:rejoin', { roomId: white.roomId, token: white.token });
  const back = await rejoined;
  const live = await restored;
  assert(back.color === 'w', 'rejoined color should stay white');
  assert(live.status === 'active', 'game should still be active after rejoin');
  assert(!live.result, 'rejoin should not forfeit the game');

  white.socket.disconnect();
  black.socket.disconnect();
  again.disconnect();
  console.log('rejoin: ok');
}

async function testForfeit() {
  const { white, black } = await match('ForWhite', 'ForBlack');
  const over = once(black.socket, 'game:over', 5000);
  white.socket.disconnect();
  const result = await over;
  assert(result.reason === 'disconnect', `expected disconnect, got ${result.reason}`);
  assert(result.outcome === 'black', `expected black win, got ${result.outcome}`);
  black.socket.disconnect();
  console.log('forfeit: ok');
}

async function testDraw() {
  const { white, black } = await match('DrawW', 'DrawB');
  const roomId = white.roomId;

  const noOffer = once(white.socket, 'error');
  white.socket.emit('game:accept_draw', { roomId });
  const noOfferErr = await noOffer;
  assert(/No draw offer/.test(noOfferErr.message), noOfferErr.message);

  const offered = once(black.socket, 'game:draw_offered');
  white.socket.emit('game:offer_draw', { roomId });
  const offer = await offered;
  assert(offer.by === 'white', `offer by ${offer.by}`);

  const selfAccept = once(white.socket, 'error');
  white.socket.emit('game:accept_draw', { roomId });
  const selfErr = await selfAccept;
  assert(/Waiting for your opponent/.test(selfErr.message), selfErr.message);

  const cleared = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('move did not clear the draw offer')), 4000);
    black.socket.on('game:state', (state) => {
      if (state.moveHistory?.length === 1 && state.drawOffer === null) {
        clearTimeout(timer);
        resolve(state);
      }
    });
  });
  white.socket.emit('game:move', { roomId, move: { from: 'e2', to: 'e4' } });
  await cleared;

  const offeredAgain = once(black.socket, 'game:draw_offered');
  white.socket.emit('game:offer_draw', { roomId });
  await offeredAgain;

  const agreed = once(white.socket, 'game:over');
  black.socket.emit('game:accept_draw', { roomId });
  const result = await agreed;
  assert(result.outcome === 'draw' && result.reason === 'agreement', JSON.stringify(result));

  white.socket.disconnect();
  black.socket.disconnect();
  console.log('draw: ok');
}

async function testPrivateHostDrop() {
  const host = await connect();
  const created = once(host, 'room:private_created');
  host.emit('room:create_private', { playerId: 'Host' });
  const room = await created;
  assert(room.token, 'private room should include a rejoin token');

  host.disconnect();
  const guest = await connect();
  const joined = once(guest, 'game:joined');
  guest.emit('room:join_private', { roomId: room.roomId, playerId: 'Guest' });
  const guestSeat = await joined;
  assert(guestSeat.color === 'b', 'guest should be black');
  assert(guestSeat.state.whiteConnected === false, 'host should be marked disconnected when the guest arrives');

  const again = await connect();
  const rejoined = once(again, 'game:rejoined');
  again.emit('game:rejoin', { roomId: room.roomId, token: room.token });
  const back = await rejoined;
  assert(back.state.whiteConnected === true, 'host rejoin should clear the disconnect');
  assert(back.state.status === 'active', 'private game should be active');

  guest.disconnect();
  again.disconnect();
  console.log('private host drop: ok');
}

(async () => {
  try {
    await testRejoin();
    await testForfeit();
    await testDraw();
    await testPrivateHostDrop();
    console.log('all passed');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
