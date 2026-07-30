# Развёртывание ShuviDoulaCamera в своём GitHub

Эта инструкция публикует из одного репозитория:

1. PWA и пользовательскую инструкцию через GitHub Pages;
2. WSS-сервис сопряжения через Cloudflare Worker;
3. portable Windows ZIP через GitHub Releases.

## 1. Создайте репозиторий

Создайте GitHub-репозиторий, загрузите весь проект и используйте `main` как
основную ветку. Папки `node_modules`, `out`, `bin`, `obj` и `artifacts` уже
исключены из Git.

Не добавляйте готовый EXE в репозиторий: self-contained сборка превышает обычный
лимит файла GitHub. Workflow загрузит ZIP в Releases, где для одного asset
доступен значительно больший лимит.

## 2. Подготовьте Cloudflare

Создайте Cloudflare API token с правом редактирования Workers. В GitHub откройте:

```text
Settings → Secrets and variables → Actions → Secrets
```

Добавьте:

| Secret | Значение |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token |
| `CLOUDFLARE_ACCOUNT_ID` | ID аккаунта Cloudflare |

## 3. Опубликуйте signaling

1. Откройте `Actions → Check and deploy ShuviDoulaCamera signaling`.
2. Нажмите `Run workflow`.
3. Включите input `deploy`.
4. Дождитесь успешного завершения.
5. В логе шага Deploy найдите строку `https://...workers.dev`, замените
   `https://` на `wss://` и добавьте обязательный `/connect`:

```text
wss://YOUR-WORKER.workers.dev/connect
```

Signaling передаёт только служебные сообщения сопряжения/WebRTC и не получает
видеопоток. После деплоя готовый WSS-адрес также выводится в summary workflow.

## 4. Добавьте repository variables

Откройте:

```text
Settings → Secrets and variables → Actions → Variables
```

Добавьте:

| Variable | Обязательно | Значение |
|---|---:|---|
| `SHUVIDOULACAMERA_SIGNALING_URL` | да | `wss://YOUR-WORKER.workers.dev/connect` |
| `SHUVIDOULACAMERA_PUBLIC_PWA_URL` | нет | полный custom-domain URL; для обычного GitHub Pages не нужен |

`SHUVIDOULACAMERA_SIGNALING_URL` используется и PWA, и Windows Release. В результате
скачанное приложение ShuviDoulaCamera уже знает правильный адрес.

## 5. Опубликуйте PWA

1. Откройте `Settings → Pages`.
2. В `Build and deployment → Source` выберите `GitHub Actions`.
3. Откройте `Actions → Deploy ShuviDoulaCamera PWA to GitHub Pages`.
4. Нажмите `Run workflow` либо отправьте новый commit в `main`.

Workflow автоматически учитывает project base path:

```text
https://OWNER.github.io/REPOSITORY/
```

Он также подставляет в кнопку стабильный адрес последнего Windows Release.

## 6. Опубликуйте Windows ZIP

1. Убедитесь, что `SHUVIDOULACAMERA_SIGNALING_URL` уже существует.
2. Откройте `Actions → Publish ShuviDoulaCamera Windows release`.
3. Нажмите `Run workflow`.
4. Введите версию вида `v0.1.0`.

Workflow:

- запускает тесты;
- создаёт self-contained single-file EXE;
- записывает `shuvidoulacamera.defaults.json` с адресами PWA и signaling;
- добавляет `START-HERE.txt`, лицензию и third-party notices;
- создаёт ZIP и SHA-256;
- публикует GitHub Release.

Стабильные адреса:

```text
https://github.com/OWNER/REPOSITORY/releases/latest/download/ShuviDoulaCamera-win-x64.zip
https://github.com/OWNER/REPOSITORY/releases/latest/download/ShuviDoulaCamera-win-x64.zip.sha256
```

После каждого нового Release PWA автоматически продолжает скачивать последнюю
версию — пересобирать сайт ради новой ссылки не нужно.

## 7. Проверьте готовый комплект

- PWA открывается по HTTPS;
- кнопка «Скачать для Windows» скачивает ZIP, а не возвращает 404;
- в ZIP есть `ShuviDoulaCamera.exe`, `shuvidoulacamera.defaults.json` и
  `START-HERE.txt`;
- ShuviDoulaCamera показывает правильные Public PWA URL и Signaling URL;
- OBS WebSocket включён на порту `4455`;
- QR открывается на телефоне;
- после кнопки **Запустить виртуальную камеру** в ShuviDoulaCamera телефон показывает
  `LIVE`;
- `OBS Virtual Camera` видна в NVIDIA Broadcast.

## Обновление

Изменения PWA публикуются после push в `main`. Для новой Windows-версии снова
запустите `Publish ShuviDoulaCamera Windows release` с увеличенной версией,
например `v0.1.1`.

## Custom domain

Если PWA работает не на стандартном `OWNER.github.io/REPOSITORY`, настройте
custom domain в `Settings → Pages` и задайте `SHUVIDOULACAMERA_PUBLIC_PWA_URL` до
создания Release. Workflow получает base URL и base path из конфигурации GitHub
Pages автоматически.
