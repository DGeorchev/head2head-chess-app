# Project Documentation:

> **Забележка:** Този документ описва първоначалната версия на проекта (университетска документация). Кодът е развит оттогава - добавени са тестове, reconnect механизъм, разделен frontend и deployment. Актуалното описание, настройки и инструкции за стартиране са в [README.md](../README.md).
# Head2Head Chess / Frontend

## 1. Project Overview

Frontend частта на проекта **Head2Head Chess** представлява React приложение за игра на шах в реално време. Тя предоставя потребителски интерфейс за matchmaking, private rooms, игрова дъска, spectator mode и преглед на историята на завършени партии.

Frontend-ът не валидира шахматните правила самостоятелно. Той визуализира състоянието, получено от backend-а, изпраща действията на потребителя чрез Socket.IO и показва резултатите от REST и WebSocket комуникацията.

Основните задачи на frontend приложението са:

- визуализация на начална страница и навигация;
- въвеждане на име на играч;
- създаване и присъединяване към шахматни стаи;
- показване на шахматната дъска по FEN позиция;
- изпращане на ходове към backend-а;
- показване на текущ статус, ход, играчи, история на ходовете и PGN;
- предоставяне на spectator режим;
- показване на завършени игри от историята.

## 2. Technologies Used

| Технология | Роля във frontend-а |
| --- | --- |
| React | Изграждане на потребителския интерфейс чрез компоненти и state management |
| Vite | Development server и production build инструмент |
| socket.io-client | Real-time комуникация с backend сървъра |
| JavaScript / JSX | Основна логика и компонентна структура |
| CSS | Layout, responsive дизайн, шахматна дъска, бутони, карти и таблици |
| Browser APIs | `sessionStorage`, `navigator.clipboard`, `window.history` |

## 3. Frontend Architecture

Frontend кодът се намира в директорията:

```text
frontend/
  index.html
  package.json
  src/
    main.jsx
    styles.css
```

### 3.1 `main.jsx`

Файлът `frontend/src/main.jsx` съдържа основната frontend логика:

- създаване на React root;
- дефиниране на Socket.IO връзката;
- клиентска навигация според `window.location.pathname`;
- страници за home, join, game, spectator и history;
- обработка на Socket.IO events;
- REST заявки към backend-а;
- визуализиране на шахматната дъска;
- управление на локални UI състояния като selected square, messages и draw offer.

### 3.2 `styles.css`

Файлът `frontend/src/styles.css` съдържа визуалния стил на приложението:

- основен layout;
- navigation bar;
- cards и panels;
- responsive grid;
- шахматна дъска 8x8;
- стилове за бели и черни фигури;
- страничен панел за информация;
- таблица с история;
- mobile адаптация.

## 4. Component Structure

| Компонент | Отговорност |
| --- | --- |
| `App` | Главен компонент, навигация и избор на текуща страница |
| `HomePage` | Начална страница, matchmaking и създаване на private room |
| `JoinPrivatePage` | Присъединяване към private room чрез invite link |
| `GamePage` | Игрова страница за играч или наблюдател |
| `ChessBoard` | Визуализация на дъската и фигурите |
| `HistoryPage` | Таблица със завършени игри и PGN преглед |
| `InfoCard` | Малка информационна карта на началната страница |
| `Badge` | Визуален етикет за статус/роля |

## 5. Routing

Проектът не използва външна routing библиотека. Навигацията се управлява ръчно чрез `window.history.pushState()` и текущия `window.location.pathname`.

| Route | Описание |
| --- | --- |
| `/` | Начална страница с matchmaking и private room |
| `/join/:roomId` | Страница за присъединяване към private room |
| `/game/:roomId` | Игрова страница за активен играч |
| `/spectate/:roomId` | Страница за наблюдател |
| `/history` | История на завършените игри |

## 6. State Management

Приложението използва React hooks за управление на състояние:

- `useState` за локални стойности като име на играч, съобщения, избрано поле, текуща игра и история;
- `useEffect` за Socket.IO subscriptions, REST зареждане и browser event listeners;
- `useMemo` за избор на текущата страница според route;
- `useRef` за съхраняване на Socket.IO client instance.

### 6.1 Session Storage

След присъединяване към игра frontend-ът записва важна информация в `sessionStorage`:

```text
room:{roomId}:color
room:{roomId}:playerId
room:{roomId}:opponentId
room:{roomId}:spectatorLink
room:{roomId}:initialState
```

Това позволява страницата `/game/:roomId` да знае цвета на играча, името му и началното състояние на играта.

## 7. Backend Communication

Frontend-ът комуникира с backend-а по два начина:

- Socket.IO за real-time действия и обновления;
- REST заявки за spectator snapshot и game history.

Адресът на backend сървъра се определя чрез:

```js
const SERVER_URL = import.meta.env.VITE_SERVER_URL
  ?? `${window.location.protocol}//${window.location.hostname}:3000`;
```

Ако няма зададена environment променлива `VITE_SERVER_URL`, frontend-ът очаква backend-а на порт `3000` на същия hostname.

## 8. Socket.IO Event Contract

### 8.1 Events, които frontend-ът изпраща

| Event | Payload | Кога се използва |
| --- | --- | --- |
| `queue:join` | `{ playerId }` | При влизане в matchmaking queue |
| `room:create_private` | `{ playerId }` | При създаване на private room |
| `room:join_private` | `{ roomId, playerId }` | При присъединяване към private room |
| `spectate:join` | `{ roomId }` | При отваряне на spectator страница |
| `game:move` | `{ roomId, move: { from, to, promotion } }` | При опит за ход |
| `game:resign` | `{ roomId }` | При предаване |
| `game:offer_draw` | `{ roomId }` | При предложение за реми |
| `game:accept_draw` | `{ roomId }` | При приемане на реми |

### 8.2 Events, които frontend-ът получава

| Event | Как се обработва във frontend-а |
| --- | --- |
| `queue:joined` | Показва позицията в queue |
| `room:private_created` | Запазва данни за стаята и показва invite link |
| `game:joined` | Запазва цвят, играч, opponent и initial state |
| `game:state` | Обновява текущото състояние на играта |
| `move:error` | Показва съобщение за невалиден ход |
| `game:over` | Показва крайния резултат и изчиства draw offer |
| `game:draw_offered` | Показва предложение за реми |
| `spectate:joined` | Показва, че spectator mode е активен |
| `error` | Показва общо съобщение за грешка |

## 9. REST API Usage

| Endpoint | Използване във frontend-а |
| --- | --- |
| `GET /api/spectate/:roomId` | Зарежда текущото публично състояние на играта |
| `GET /api/games` | Зарежда списък със завършени игри |
| `GET /api/games/:roomId` | Зарежда конкретна игра и нейния PGN |

`/api/spectate/:roomId` се използва и като fallback при отваряне на игрова или spectator страница, за да може UI-ят да покаже актуално състояние дори преди следващ Socket.IO update.

## 10. Chess Board Visualization

Шахматната дъска се визуализира от компонента `ChessBoard`.

### 10.1 FEN parsing

Backend-ът изпраща FEN позиция. Frontend-ът я преобразува до 8x8 масив чрез функцията `fenToBoard(fen)`.

Функцията:

- взима board placement частта от FEN;
- разделя я по редове;
- превръща цифрите в празни квадратчета;
- запазва буквите като фигури.

### 10.2 Square names

Функцията `squareName(row, col)` превръща координатите от масива в шахматни полета като:

```text
a8, b8, c8 ... h1
```

Тези стойности се използват при изпращане на ходове към backend-а.

### 10.3 Board orientation

Дъската поддържа ориентация според цвета на играча:

- white player вижда стандартна ориентация;
- black player вижда обърната дъска;
- spectator по подразбиране вижда white orientation.

### 10.4 Piece styling

Фигурите се показват чрез Unicode шахматни символи. В CSS са отделени стилове за:

- `.white-piece` - светла фигура с тъмен контур;
- `.black-piece` - тъмна фигура със сянка;
- `.square.light` и `.square.dark` - светли и тъмни полета;
- `.square.selected` - визуална индикация за избрано поле.

Дъската е CSS grid с фиксирана 8x8 структура:

```css
grid-template-columns: repeat(8, minmax(0, 1fr));
grid-template-rows: repeat(8, minmax(0, 1fr));
aspect-ratio: 1 / 1;
```

Това гарантира, че всички квадратчета са еднакви по размер.

## 11. Main User Flows

### 11.1 Matchmaking game

1. Потребителят отваря `/`.
2. Въвежда име.
3. Натиска `Join matchmaking queue`.
4. Frontend-ът изпраща `queue:join`.
5. При `game:joined` записва данните в `sessionStorage`.
6. Потребителят се пренасочва към `/game/:roomId`.
7. Дъската се обновява чрез `game:state`.

### 11.2 Private room

1. Потребителят отваря `/`.
2. Въвежда име.
3. Натиска `Create private room`.
4. Frontend-ът изпраща `room:create_private`.
5. При `room:private_created` показва invite link.
6. Вторият играч отваря `/join/:roomId`.
7. След join двамата играчи използват `/game/:roomId`.

### 11.3 Making a move

1. Играчът избира начално поле.
2. Frontend-ът запазва selected square.
3. Играчът избира крайно поле.
4. Frontend-ът изпраща `game:move`.
5. Backend-ът валидира хода.
6. При валиден ход идва `game:state`.
7. При невалиден ход идва `move:error`.

### 11.4 Spectator mode

1. Потребителят отваря `/spectate/:roomId`.
2. Frontend-ът изпраща `spectate:join`.
3. Зарежда се snapshot чрез `GET /api/spectate/:roomId`.
4. Наблюдателят получава `game:state` updates.
5. При опит за ход UI-ят показва, че spectators не могат да местят фигури.

### 11.5 Game history

1. Потребителят отваря `/history`.
2. Frontend-ът изпраща `GET /api/games`.
3. Завършените игри се показват в таблица.
4. При избор на игра frontend-ът изпраща `GET /api/games/:roomId`.
5. PGN записът се показва в страничен панел.

## 12. UI Screens

### 12.1 Home page

Началната страница съдържа:

- име на проекта;
- кратко описание;
- поле за player name;
- бутон за matchmaking;
- бутон за private room;
- показване на invite link при създадена private стая;
- информационни карти за основните режими.

### 12.2 Game page

Игровата страница съдържа:

- заглавие и room ID;
- badge с ролята на потребителя;
- шахматна дъска;
- съобщения за грешки и статус;
- страничен панел с game info;
- spectator link;
- бутони за resign и offer draw;
- move history;
- PGN.

### 12.3 History page

Страницата с история съдържа:

- таблица със завършени игри;
- room identifier;
- играчи с бели и черни;
- outcome;
- reason;
- брой ходове;
- PGN preview за избрана игра.

## 13. Error Handling

Frontend-ът обработва грешки чрез локални UI съобщения.

Примери:

- празно име на играч;
- невъзможност за join към private room;
- липсващо или невалидно game state;
- невалиден шахматен ход;
- опит spectator да мести фигури;
- опит за ход, когато не е ред на играча;
- неуспешно зареждане на history;
- липса на връзка със сървъра.

Socket връзката се показва в navigation bar чрез статус:

- `WS connected`;
- `WS disconnected`.

## 14. Styling and Responsive Design

CSS файлът дефинира:

- светъл page background;
- тъмна navigation лента;
- card-based layout;
- two-column layout за game и history страници;
- responsive преминаване към една колона под `1000px`;
- mobile адаптация под `640px`;
- скриване на координатите на квадратчетата на малки екрани;
- по-тънък border на дъската на mobile.

Основната дъска използва `aspect-ratio: 1 / 1`, за да остане квадратна при различни размери на екрана.

## 15. Installation and Start

### 15.1 Install dependencies

```bash
cd frontend
npm install
```

### 15.2 Start development server

```bash
npm run dev
```

Frontend-ът стартира на:

```text
http://localhost:5173
```

### 15.3 Production build

```bash
npm run build
```

Build output се генерира в:

```text
frontend/dist/
```

## 16. Manual Testing

### 16.1 Matchmaking

1. Стартира се backend сървърът.
2. Стартира се frontend dev server.
3. Отварят се два браузъра или два профила.
4. Въвеждат се различни имена.
5. И двамата потребители натискат `Join matchmaking queue`.
6. Проверява се дали двамата са пренасочени към една и съща стая.
7. Правят се валидни и невалидни ходове.

### 16.2 Private room

1. Първият потребител създава private room.
2. Копира invite link.
3. Вторият потребител отваря линка.
4. Въвежда име и се присъединява.
5. Проверява се дали дъската се появява и при двамата.

### 16.3 Spectator

1. От активна игра се копира spectator link.
2. Линкът се отваря в трети браузър.
3. Проверява се дали дъската се обновява при ходове.
4. Проверява се дали spectator не може да прави ход.

### 16.4 History

1. Завършва се игра чрез resign или draw.
2. Отваря се `/history`.
3. Проверява се дали играта се появява в таблицата.
4. Избира се играта.
5. Проверява се дали PGN записът се показва.

## 17. Limitations

Текущата frontend реализация има няколко ограничения:

- няма отделна routing библиотека;
- няма централен state management като Redux или Zustand;
- няма автоматизирани frontend тестове;
- няма drag-and-drop местене на фигури;
- ходовете се правят чрез два клика;
- няма визуализация на legal moves;
- няма таймер/часовник;
- няма login или потребителски профили;
- няма replay на завършени игри ход по ход.

## 18. Future Improvements

Възможни подобрения за frontend частта:

- drag-and-drop за местене на фигури;
- highlight на legal moves;
- визуален индикатор за шах;
- captured pieces panel;
- timers за двамата играчи;
- replay mode за завършени игри;
- по-добра mobile навигация;
- toast notifications;
- автоматичен reconnect flow;
- frontend unit и component tests;
- отделяне на компонентите в отделни файлове;
- използване на React Router;
- TypeScript миграция.

## 19. Conclusion

Frontend частта на **Head2Head Chess** осигурява цялостен потребителски интерфейс за шахматна игра в реално време. Тя покрива основните потребителски сценарии: намиране на противник, private room покана, игра на шах, наблюдение на партия и преглед на история.

Приложението е изградено с React и Vite, комуникира с backend-а чрез Socket.IO и REST, и визуализира шахматната позиция чрез FEN. Frontend-ът е фокусиран върху интерактивност, ясно представяне на game state и удобна работа с real-time updates.
