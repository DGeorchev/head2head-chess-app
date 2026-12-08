# Chess Frontend

React + Vite frontend built for the provided Socket.IO chess backend.

## Backend assumptions

Backend runs on:

```text
http://localhost:3000
ws://localhost:3000
```

The frontend uses these Socket.IO events:

- `queue:join`
- `room:create_private`
- `room:join_private`
- `spectate:join`
- `game:move`
- `game:resign`
- `game:offer_draw`
- `game:accept_draw`

And these REST endpoints:

- `GET /health`
- `GET /api/spectate/:roomId`
- `GET /api/games`
- `GET /api/games/:roomId`

## Start

In the backend folder:

```bash
npm install
npm start
```

In this frontend folder:

```bash
npm install
npm run dev
```

Open:

```text
http://localhost:5173
```

## Pages

- `/` — lobby, matchmaking, private room creation
- `/join/:roomId` — join a private room as black
- `/game/:roomId` — player board
- `/spectate/:roomId` — spectator board
- `/history` — completed games from SQLite
