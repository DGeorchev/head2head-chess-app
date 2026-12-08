# Head 2 Head Chess

[![CI](https://github.com/DGeorchev/head2head-chess-app/actions/workflows/ci.yml/badge.svg)](https://github.com/DGeorchev/head2head-chess-app/actions/workflows/ci.yml)

A real-time, two-player chess game that runs in the browser. You can get matched with a random opponent, invite a friend to a private room, or just watch someone else's game. Finished games are saved so you can look back at them later.

**Live demo: https://head2head-chess-app.onrender.com**

It runs on Render's free plan, so if nobody has visited for a while the first load can take up to a minute while it wakes up. To try it alone, enter a name, click "Create private room", and open the invite link in a second browser tab. If a friend is online at the same time, "Join matchmaking queue" pairs you with each other.

I built it to learn how real-time apps actually work: keeping two browsers in sync, deciding what the server should trust, and handling the messy case where someone's connection drops in the middle of a game.

![A game in progress](docs/screenshot-game.png)

## What it does

- **Matchmaking.** Join the queue and you are paired with the next person who joins. Colors are assigned at random.
- **Private rooms.** Create a room, send the invite link to a friend, and they join as black.
- **Spectating.** Anyone with the spectator link can watch a live game. They see every move but cannot play.
- **Full chess rules.** Check, checkmate, stalemate, castling, en passant, promotion (you pick the piece), threefold repetition, the fifty-move rule and insufficient material.
- **Resign and draw offers.** Offer a draw, and your opponent can accept it.
- **Reconnecting.** If you refresh the page or lose your connection, you have 30 seconds to come back and keep playing. If you do not, you forfeit.
- **Game history.** Completed games are stored in SQLite with their moves and PGN, and you can browse them on the history page.

## How it works

```
Browser (React)  <--- Socket.IO --->  Node server  --->  SQLite
                 <---- REST ------->  (Express)           (finished games)
```

The server owns the game. A client only says "I want to move from e2 to e4". The server checks that it is your turn, that the move is legal (using chess.js), and only then updates the game and tells everyone in the room. A modified client cannot cheat because the browser is never trusted to decide anything.

Live games are kept in memory because they change constantly. When a game ends, it is written to SQLite in a single transaction. Players get a secret token when they sit down, which is how the server recognises them if they reconnect on a new connection.

## Running it locally

You need Node.js 22 or newer.

Start the backend:

```bash
cd backend
npm install
npm start
```

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. To try it by yourself, open the site in two different browser windows (or one normal and one private window), enter a name in each, and join the queue in both.

### Settings

Everything has a sensible default for local use. These are the backend settings you can change with environment variables:

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port the server listens on |
| `CLIENT_URL` | `http://localhost:5173` | Where the frontend is hosted, used to build invite links |
| `STATIC_DIR` | `frontend/dist` | Built frontend for the server to serve. Only used if the folder exists |
| `CORS_ORIGIN` | `*` | Which website is allowed to call the API. Set this to your real domain when you deploy |
| `RECONNECT_GRACE_MS` | `30000` | How long a disconnected player has to come back |
| `DB_PATH` | `backend/data/chess_games.db` | Where the SQLite file lives |
| `WAITING_ROOM_TTL_MS` | `1800000` | How long an unjoined private room is kept |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS` | `30` / `5000` | Max events per socket in each time window |

For example, `PORT=4000 npm start` on Mac or Linux, or `$env:PORT=4000; npm start` in PowerShell.

The frontend looks for the server at port 3000 on the same host. To point it somewhere else, copy `frontend/.env.example` to `frontend/.env` and edit `VITE_SERVER_URL`.

## Running it with Docker

The included `Dockerfile` builds the frontend and runs everything as a single service, with the server also serving the web app:

```bash
docker build -t head2head-chess .
docker run -p 3000:3000 head2head-chess
```

Then open http://localhost:3000. Finished games live in the container's SQLite file, so mount a volume at `/app/backend/data` if you want them to survive a restart.

## Deploying to Render

The repo includes a `render.yaml`, so deploying is mostly clicking:

1. Push the repo to GitHub.
2. In Render, choose New, then Blueprint, and pick this repository.
3. Render builds the Docker image and gives you a public `onrender.com` address. Invite links use that address automatically.

On Render's free plan the service goes to sleep after about 15 minutes without visitors, so the first load can take up to a minute. The free disk is also wiped whenever the service restarts, which means game history resets. Live games are not affected by sleeping while players are connected, but a restart ends them.

If you try it alone, create a private room and open the invite link in a second browser tab.

## Tests

```bash
cd backend
npm test
```

There are 46 tests using Node's built-in test runner, so there is nothing extra to install. A few are unit tests for the small pieces (input validation, the rate limiter, room state). Most are integration tests that start the real server on a random port with a throwaway database and connect to it with real Socket.IO clients. They play out whole games: checkmate, promotion, resignation, draws, private rooms, dropped connections, forfeits, and malformed or abusive input.

## Project layout

```
backend/
  src/
    server.js          Express app, REST routes, startup and shutdown
    socket.js          Socket.IO event handlers
    db.js              SQLite setup and queries
    config.js          Environment-based settings
    lib/
      gameManager.js   Moves, game endings, reconnect and forfeit logic
      matchmaking.js   The queue and private rooms
      roomState.js     In-memory rooms and what gets sent to clients
      validation.js    Checks for everything clients send
      rateLimit.js     Per-socket rate limiter
  tests/               Unit and integration tests
frontend/
  src/
    pages/             Home, join, game, history and not-found pages
    components/        Board, promotion picker, move list
    hooks/             Socket connection and routing
    lib/               Chess helpers and session storage
```

## API

**REST**

| Endpoint | Returns |
| --- | --- |
| `GET /health` | Server status and number of live rooms |
| `GET /api/spectate/:roomId` | Current state of a live game |
| `GET /api/games?limit=20` | Most recent finished games |
| `GET /api/games/:roomId` | One finished game, with its PGN and every move |

**Socket.IO events the client sends:** `queue:join`, `room:create_private`, `room:join_private`, `game:rejoin`, `spectate:join`, `game:move`, `game:resign`, `game:offer_draw`, `game:accept_draw`.

**Events the server sends back:** `queue:joined`, `room:private_created`, `game:joined`, `game:rejoined`, `game:state`, `game:over`, `game:draw_offered`, `spectate:joined`, `move:error`, `error`.

## Known limitations

- Live games are only in memory, so restarting the server ends any game in progress. Finished games are safe.
- There are no accounts or ratings. You just pick a name.
- There is no chess clock yet.
- The board does not highlight legal moves.
- `npm audit` still reports a few issues that I could not fix safely. They are in `tar`, which is only used while installing `sqlite3`, and in the `ws` package inside `socket.io-client`. The server's own `ws` is up to date.

## Ideas for later

Chess clocks and time controls, a move-by-move replay of finished games, legal-move highlighting, accounts with ratings, and saving live games so they survive a restart.

## Documentation

The original project write-up, in Bulgarian, is in [docs/Documentation.bg.md](docs/Documentation.bg.md) and [docs/Frontend-Documentation.bg.md](docs/Frontend-Documentation.bg.md). It describes the first version, so the README above is the current reference.

## License

MIT. See [LICENSE](LICENSE).
