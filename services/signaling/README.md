# ShuviDoulaCamera signaling

Отдельный signaling-компонент ShuviDoulaCamera. Он только знакомит WebRTC-пиры и
пересылает SDP/ICE JSON адресному участнику; видеопоток через этот сервер не
идёт.

Компонент имеет два взаимозаменяемых запуска:

- Cloudflare Worker с отдельным Durable Object на каждую комнату;
- локальный Node.js + `ws` сервер для разработки и работы в одной LAN.

Публичный WebSocket endpoint в обоих случаях — `/connect`. Клиент не передаёт
комнату или секрет в URL: первым WebSocket-сообщением всегда отправляется
`hello`.

## Быстрый локальный запуск

Требуется Node.js 22.13 или новее.

```bash
npm install
npm run dev
```

По умолчанию сервер слушает `0.0.0.0:8787`:

```text
ws://<IP-компьютера-в-LAN>:8787/connect
```

Переменные окружения:

- `HOST` — интерфейс прослушивания, по умолчанию `0.0.0.0`;
- `PORT` — порт, по умолчанию `8787`;
- `ALLOWED_ORIGINS` — необязательный список разрешённых browser origins через
  запятую.

Проверка состояния: `GET /health`.

## Cloudflare

Локальная среда Worker:

```bash
npm run dev:worker
```

Деплой:

```bash
npx wrangler login
npm run deploy
```

После деплоя клиент подключается ровно к:

```text
wss://<worker-domain>/connect
```

Worker читает только первый `hello`, выбирает Durable Object по `room` и
связывает два WebSocket. Последующие сообщения идут в объект комнаты. Сырой
секрет не помещается в URL и не сохраняется: объект хранит только
`SHA-256(room + NUL + secret)` в Durable Object Storage.

Чтобы ограничить browser origins в Cloudflare, добавьте переменную
`ALLOWED_ORIGINS` (список через запятую) через Wrangler/Cloudflare dashboard.
Отсутствие переменной разрешает все origins.

## JSON-протокол

Все сообщения — текстовый JSON. Бинарные WebSocket frames отклоняются.

### Подключение

Клиент обязан первым отправить:

```json
{
  "type": "hello",
  "room": "studio_01",
  "secret": "long-random-secret",
  "role": "sender"
}
```

Роли: `sender`, `receiver`, `controller`.

Сервер отвечает:

```json
{
  "type": "ready",
  "peerId": "server-generated-id",
  "peers": [
    { "peerId": "existing-peer-id", "role": "receiver" }
  ]
}
```

Остальные участники получают:

```json
{
  "type": "peer-joined",
  "peer": { "peerId": "server-generated-id", "role": "sender" }
}
```

При отключении:

```json
{
  "type": "peer-left",
  "peerId": "server-generated-id",
  "role": "sender"
}
```

### WebRTC signal

Клиент отправляет SDP offer/answer или ICE candidate только конкретному пиру:

```json
{
  "type": "signal",
  "target": "target-peer-id",
  "payload": { "type": "offer", "sdp": "v=0..." }
}
```

Получатель видит доверенный `from`, проставленный сервером:

```json
{
  "type": "signal",
  "from": "source-peer-id",
  "target": "target-peer-id",
  "payload": { "type": "offer", "sdp": "v=0..." }
}
```

### Ping/pong и ошибки

```json
{ "type": "ping", "nonce": "optional-id" }
{ "type": "pong", "nonce": "optional-id" }
```

На невалидное или невозможное действие сервер отвечает:

```json
{
  "type": "error",
  "code": "TARGET_NOT_FOUND",
  "message": "target peer is not connected",
  "fatal": false
}
```

При `fatal: true` соединение закрывается. Неверный секрет даёт
`AUTH_FAILED` и close code `4403`.

## Ограничения

- максимум 64 KiB на одно JSON-сообщение;
- максимум 48 KiB на `signal.payload`;
- максимум 16 участников в комнате;
- `room`: 1–64 символа из `A-Z`, `a-z`, `0-9`, `_`, `-`;
- `secret`: 8–256 UTF-8 байт;
- JSON payload ограничен по глубине и количеству узлов;
- peer id всегда назначает сервер, поле `from` от клиента запрещено;
- ожидание первого `hello` — 10 секунд.

Эти лимиты относятся к signaling, а не к частоте видео. 60 FPS согласуется
через WebRTC media constraints/SDP и зависит от камеры телефона, кодека, сети и
декодера на ПК.

Для соединений через сложный NAT/мобильную сеть одного signaling недостаточно:
клиентам потребуется настроенный TURN-сервер. В одной LAN обычно достаточно
host ICE candidates.

## Проверки

```bash
npm run typecheck
npm test
# либо обе проверки:
npm run check
```

Тесты покрывают строгую валидацию протокола, hash-аутентификацию комнаты,
адресную маршрутизацию, join/leave broadcasts, ошибки и настоящий локальный
WebSocket round-trip через `/connect`.
