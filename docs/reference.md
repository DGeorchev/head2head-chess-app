# Reference

Details that did not fit in the main README.

## Settings

Everything has a default for local use. These backend settings can be changed with environment variables:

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

## Docker and deployment

The `Dockerfile` builds the frontend and runs everything as one service, with the server also serving the web app:

```bash
docker build -t head2head-chess .
docker run -p 3000:3000 head2head-chess
```

Finished games live in the container's SQLite file, so mount a volume at `/app/backend/data` if you want them to survive a restart.

`render.yaml` is a Render Blueprint: choose New, then Blueprint, pick the repository, and Render builds the Docker image and serves it on an `onrender.com` address. On the free plan the service sleeps after about 15 minutes without visitors, and the disk is wiped on restart, so game history resets and games in progress end.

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

## Known dependency warnings

`npm audit` reports a few issues I could not fix safely. They are in `tar`, which is only used while installing `sqlite3`, and in the `ws` package inside `socket.io-client`. The server's own `ws` is up to date.

## Original write-up

The first version of the project was documented in Bulgarian: [Documentation.bg.md](Documentation.bg.md) and [Frontend-Documentation.bg.md](Frontend-Documentation.bg.md). It describes the early version, so the README is the current reference.
