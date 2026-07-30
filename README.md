# ShuviDoulaCamera

![ShuviDoulaCamera — Phone → WebRTC → OBS → NVIDIA](public/og.png)

**ShuviDoulaCamera** превращает камеру iPhone или Android в веб-камеру Windows:

```text
телефон → WebRTC → OBS Browser Source → OBS Virtual Camera → NVIDIA Broadcast
```

[Скачать ShuviDoulaCamera](../../releases/latest/download/ShuviDoulaCamera-win-x64.zip)
· [SHA-256](../../releases/latest/download/ShuviDoulaCamera-win-x64.zip.sha256)
· [Все версии](../../releases)
· [Инструкция развёртывания](docs/GITHUB_DEPLOY.md)

## Что входит в проект

| Компонент | Где работает | Что делает |
|---|---|---|
| ShuviDoulaCamera PWA | iPhone / Android | Получает камеру, показывает реальный FPS и отправляет видео по WebRTC |
| ShuviDoulaCamera | Windows 10/11 x64 | Создаёт QR, настраивает OBS и запускает OBS Virtual Camera |
| Signaling | Cloudflare Worker | Знакомит WebRTC-устройства; видеопоток через него не проходит |
| OBS Studio | Windows | Принимает Browser Source и предоставляет виртуальную камеру |

Отдельный нативный драйвер ShuviDoulaCamera не устанавливается: Windows видит
**OBS Virtual Camera**. NVIDIA Broadcast может взять её как вход, применить
эффекты и создать своё устройство **Camera (NVIDIA Broadcast)**; для этого
нужна совместимая NVIDIA RTX-видеокарта и актуальный драйвер.

## Быстрый старт пользователя

1. Установите [OBS Studio](https://obsproject.com/download).
2. В OBS откройте `Tools → WebSocket Server Settings`, включите сервер, оставьте
   порт `4455` и задайте пароль.
3. [Скачайте ShuviDoulaCamera](../../releases/latest/download/ShuviDoulaCamera-win-x64.zip),
   распакуйте ZIP и запустите `ShuviDoulaCamera.exe`.
4. Введите пароль OBS, нажмите **Сохранить** и **Проверить OBS**.
5. Нажмите **Новая комната** и отсканируйте QR телефоном.
6. На телефоне выберите `Плавно · 720p60`, нажмите **Включить камеру** и
   разрешите доступ.
7. В ShuviDoulaCamera нажмите **Запустить виртуальную камеру**.
8. В NVIDIA Broadcast выберите `OBS Virtual Camera` и `1280×720 · 60 FPS`, если
   режим доступен; в Zoom/Discord выберите `Camera (NVIDIA Broadcast)`.

Полная инструкция находится непосредственно в PWA по маршруту `/guide/`.

## Возможности

- iOS Safari и Android Chrome;
- `720p60`, `1080p60`, `1080p30`, `720p30`;
- фактическое разрешение, FPS, битрейт и задержка;
- выбор камеры/объектива, фонарик при поддержке устройства;
- Screen Wake Lock;
- QR, полная sender-ссылка и ручной код `ROOM.SECRET`;
- несколько receiver-пиров;
- автоматическое создание сцены и Browser Source в OBS;
- запуск/остановка OBS Virtual Camera;
- устанавливаемая PWA и offline shell;
- self-contained portable Windows ZIP без отдельного .NET;
- автоматические GitHub Pages, Cloudflare и Release workflows.

## Развернуть у себя

Подробный порядок с названиями всех полей находится в
[docs/GITHUB_DEPLOY.md](docs/GITHUB_DEPLOY.md). Кратко:

1. загрузите проект в GitHub;
2. добавьте Cloudflare secrets;
3. запустите workflow **Check and deploy ShuviDoulaCamera signaling**;
4. добавьте repository variable `SHUVIDOULACAMERA_SIGNALING_URL`;
5. выберите `Settings → Pages → Source → GitHub Actions`;
6. запустите **Deploy ShuviDoulaCamera PWA to GitHub Pages**;
7. запустите **Publish ShuviDoulaCamera Windows release** с версией `v0.1.0`.

Release workflow создаёт:

```text
ShuviDoulaCamera-win-x64.zip
ShuviDoulaCamera-win-x64.zip.sha256
```

В ZIP автоматически записываются адрес опубликованной PWA и
`SHUVIDOULACAMERA_SIGNALING_URL`. Поэтому обычному пользователю остаётся ввести только
пароль OBS.

## Почему не ввод IP компьютера

Доступ к камере в PWA требует HTTPS. Страница GitHub Pages по HTTPS не может
одинаково надёжно на iOS и Android подключаться к обычному
`ws://192.168.x.x`: браузеры блокируют mixed content и могут ограничивать
доступ к локальной сети.

Поэтому оба устройства делают исходящее WSS-подключение к signaling, обмениваются
WebRTC-данными, а видео в обычной LAN идёт напрямую телефон ↔ ПК. Полностью
автономный IP-режим потребовал бы доверенного локального HTTPS-сертификата на
телефоне или нативного мобильного клиента.

## 60 FPS

Рекомендуемый режим — `720p60`. `1080p60` доступен для мощных телефонов и хорошей
сети. Фактическая частота зависит от:

- камеры, браузера, освещения и температуры телефона;
- Wi‑Fi 5/6 и отсутствия guest/client isolation;
- Ethernet-подключения ПК;
- `Settings → Video → Common FPS Values → 60` в OBS;
- нагрузки эффектов NVIDIA Broadcast.

PWA показывает реальный режим камеры и не выдаёт запрошенные 60 FPS за
фактические.

## Локальная разработка

PWA:

```bash
npm ci
npm run dev
npm test
```

Signaling:

```bash
cd services/signaling
npm ci
npm run check
npm run dev
```

Windows:

```powershell
cd apps\windows
dotnet restore PhoneCam.sln
dotnet test PhoneCam.sln -c Release
.\publish.ps1
```

Для PWA/Vinext используйте Node.js 22 LTS.

## Структура репозитория

```text
app/                         PWA, инструкция, sender и OBS receiver
public/                      manifest, service worker, icons, social card
services/signaling/          Cloudflare Worker и локальный WebSocket broker
apps/windows/                WPF-приложение, тесты и release-упаковка
.github/workflows/           Pages, signaling, Windows CI и GitHub Release
docs/                        инструкция владельца GitHub-репозитория
```

## Безопасность и ограничения

- `room` и `secret` находятся во fragment URL и не отправляются веб-серверу;
- broker хранит только SHA-256 секрета комнаты;
- media-трафик защищён DTLS-SRTP средствами WebRTC;
- пароль OBS хранится локально в
  `%LOCALAPPDATA%\ShuviDoulaCamera\settings.json`;
- текущий EXE не подписан Authenticode и может вызвать SmartScreen;
- аудио телефона пока не передаётся;
- iOS приостанавливает камеру при блокировке экрана;
- сложные NAT/VLAN и разные сети могут потребовать TURN.

Исходный код распространяется по [MIT License](LICENSE). OBS Studio — отдельная
внешняя зависимость под GPL-2.0-or-later; подробнее в
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
