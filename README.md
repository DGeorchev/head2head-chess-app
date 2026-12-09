# Head 2 Head Chess

[![CI](https://github.com/DGeorchev/head2head-chess-app/actions/workflows/ci.yml/badge.svg)](https://github.com/DGeorchev/head2head-chess-app/actions/workflows/ci.yml)

A real-time, two-player chess game that runs in the browser. You can get matched with a random opponent, invite a friend to a private room, or watch someone else's game. Finished games are saved so you can look back at them.

Built with React, Socket.IO, Express and SQLite, tested with Node's test runner, run in Docker and checked by GitHub Actions on every push.

**Live demo: https://head2head-chess-app.onrender.com**

It runs on Render's free plan, so the first load can take up to a minute while it wakes up. To try it alone, enter a name, click "Create private room" and open the invite link in a second tab.

![A game in progress](docs/screenshot-game.png)

I built it to learn how real-time apps actually work: keeping two browsers in sync, deciding what the server should trust, and handling the messy case where someone's connection drops in the middle of a game.

## What it does

- Matchmaking: join the queue and you're paired with the next person who joins, with colors picked at random.
- Private rooms: create a room, send the invite link, and your friend joins as black.
- Spectating: anyone with the spectator link can watch a live game but can't play.
- Full chess rules, including castling, en passant, promotion, checkmate, stalemate, threefold repetition, the fifty-move rule and insufficient material.
- Resigning and draw offers.
- Reconnecting: if you refresh or lose your connection you have 30 seconds to come back, otherwise you forfeit.
- Game history: finished games are stored with their moves and PGN and can be browsed on the history page.

## How it works

```
Browser (React)  <--- Socket.IO --->  Node server  --->  SQLite
                 <---- REST ------->  (Express)           (finished games)
```

The server owns the game. A client only says "I want to move from e2 to e4". The server checks that it's your turn and that the move is legal (using chess.js), and only then updates the game and tells everyone in the room. A modified client can't cheat because the browser is never trusted to decide anything. Socket events are also validated and rate-limited per connection.

Live games are kept in memory because they change constantly. When a game ends it is written to SQLite in a single transaction. Players get a secret token when they sit down, which is how the server recognises them if they reconnect on a new connection.

## Tests

```bash
cd backend
npm test
```

There are 46 tests. A few are unit tests for small pieces like input validation and the rate limiter. Most are integration tests that start the real server on a random port with a throwaway database and connect with real Socket.IO clients. They play out whole games: checkmate, promotion, resignation, draws, private rooms, dropped connections, forfeits, and malformed or abusive input.

## Running it locally

You need Node.js 22 or newer. Start the backend:

```bash
cd backend
npm install
npm start
```

Then, in a second terminal, the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 in two browser windows (one can be private), enter a name in each and join the queue in both.

Settings, Docker, Render deployment, the API and the project layout are in [docs/reference.md](docs/reference.md).

## What's next

- Live games only exist in memory, so restarting the server ends any game in progress. Finished games are safe.
- No accounts or ratings yet, you just pick a name.
- No chess clock or time controls.
- Legal moves aren't highlighted on the board, and finished games can't be replayed move by move yet.

## License

MIT. See [LICENSE](LICENSE).
