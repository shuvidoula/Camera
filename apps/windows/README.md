# ShuviDoulaCamera

ShuviDoulaCamera — Windows-компаньон одноимённой PWA. Он создаёт защищённую
комнату и QR, добавляет receiver как `browser_source` в OBS и запускает
**OBS Virtual Camera**.

## Установка пользователя

1. Скачайте `ShuviDoulaCamera-win-x64.zip` из GitHub Releases.
2. Полностью распакуйте ZIP.
3. Установите OBS Studio 28 или новее.
4. В OBS откройте `Tools → WebSocket Server Settings`, включите сервер, оставьте
   порт `4455` и задайте пароль.
5. Запустите `ShuviDoulaCamera.exe`.
6. Введите пароль OBS, нажмите **Сохранить** и **Проверить OBS**.

Release ZIP содержит `shuvidoulacamera.defaults.json` с Public PWA URL и signaling URL.
Если файл отсутствует, укажите адреса вручную:

```text
Public PWA URL: https://user.github.io/repository
Signaling URL:  wss://worker.example.workers.dev/connect
```

## Каждый запуск

1. Нажмите **Новая комната**.
2. Отсканируйте QR телефоном.
3. На телефоне выберите профиль и нажмите **Включить камеру**.
4. В ShuviDoulaCamera нажмите **Запустить виртуальную камеру**.
5. В NVIDIA Broadcast выберите `OBS Virtual Camera` и `1280×720 · 60 FPS`, если
   режим доступен.
6. В Zoom/Discord выберите `Camera (NVIDIA Broadcast)`.

Если OBS закрыт и установлен стандартным инсталлятором, ShuviDoulaCamera попробует
запустить его свёрнутым. Приложение автоматически:

- создаёт/обновляет сцену `ShuviDoulaCamera`;
- создаёт/обновляет `ShuviDoulaCamera Receiver` типа `browser_source`;
- переключает текущую сцену OBS;
- вызывает `StartVirtualCam`.

Настройки сохраняются в
`%LOCALAPPDATA%\ShuviDoulaCamera\settings.json`. Пароль OBS хранится локально
как обычный текст — не публикуйте этот файл.

## 60 FPS

Рекомендуется `1280×720 @ 60 FPS`. Для фактических 60 FPS нужны режим 720p60 на
телефоне, хорошая сеть, `Settings → Video → Common FPS Values → 60` в OBS и
достаточная производительность устройств. WebRTC может адаптировать поток.

## Сборка разработчика

```powershell
dotnet restore PhoneCam.sln
dotnet test PhoneCam.sln -c Release
dotnet build PhoneCam.sln -c Release --no-restore
.\publish.ps1
```

Локальная release-упаковка:

```powershell
.\package-release.ps1 `
  -Version 0.1.0 `
  -PublicPwaUrl https://user.github.io/repository `
  -SignalingUrl wss://worker.example.workers.dev/connect
```

Результат:

```text
release\ShuviDoulaCamera-win-x64.zip
release\ShuviDoulaCamera-win-x64.zip.sha256
```

## Ограничения

- OBS устанавливается отдельно.
- Отдельного нативного драйвера ShuviDoulaCamera нет.
- Preview находится в OBS, а не в ShuviDoulaCamera.
- ShuviDoulaCamera переключает текущую Program Scene на одноимённую сцену.
- EXE пока не подписан Authenticode.
- NVIDIA Broadcast может снизить итоговый FPS.
