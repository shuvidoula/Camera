import type { Metadata } from "next";
import { InstallPwaButton } from "../components/InstallPwaButton";
import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import {
  configuredSignalUrl,
  releaseLinks,
  siteLinks,
} from "../lib/site";

export const metadata: Metadata = {
  title: "Пошаговая инструкция",
  description:
    "Как подключить камеру iPhone или Android к OBS Virtual Camera и NVIDIA Broadcast через ShuviDoulaCamera.",
};

const obsDownloadUrl = "https://obsproject.com/download";
const nvidiaDownloadUrl =
  "https://www.nvidia.com/en-us/geforce/broadcasting/broadcast-app/";

export default function GuidePage() {
  return (
    <>
      <SiteHeader />
      <main className="docs-main">
        <header className="shell docs-hero">
          <span className="eyebrow">Инструкция пользователя</span>
          <h1>Телефон как веб-камера: от установки до LIVE</h1>
          <p>
            Первая настройка занимает несколько минут. После неё для нового
            подключения достаточно открыть ShuviDoulaCamera, отсканировать QR и
            нажать одну кнопку.
          </p>
          <div className="hero-actions">
            <a
              className="primary-button button-auto"
              href={releaseLinks.desktop}
            >
              Скачать ShuviDoulaCamera
            </a>
            <a className="secondary-button button-auto" href="#step-1">
              Начать настройку
            </a>
          </div>
        </header>

        <div className="shell docs-layout">
          <aside className="docs-sidebar">
            <strong>На этой странице</strong>
            <nav aria-label="Содержание инструкции">
              <a href="#before-start">Что понадобится</a>
              <a href="#step-1">1. Настроить OBS</a>
              <a href="#step-2">2. Запустить ShuviDoulaCamera</a>
              <a href="#step-3">3. Связать телефон</a>
              <a href="#step-4">4. Запустить камеру</a>
              <a href="#step-5">5. NVIDIA Broadcast</a>
              <a href="#install-pwa">Установка PWA</a>
              <a href="#problems">Решение проблем</a>
            </nav>
          </aside>

          <article className="docs-content">
            <section id="before-start">
              <span className="docs-step-label">Перед началом</span>
              <h2>Что понадобится</h2>
              <ul className="check-list">
                <li>Windows 10 или 11 x64.</li>
                <li>iPhone с Safari либо Android с Chrome.</li>
                <li>
                  Телефон и ПК в одной обычной сети; гостевой Wi‑Fi с изоляцией
                  клиентов не подходит.
                </li>
                <li>
                  <a href={obsDownloadUrl}>OBS Studio 28+</a> с Browser Source,
                  Virtual Camera и встроенным obs-websocket.
                </li>
                <li>
                  <a href={nvidiaDownloadUrl}>NVIDIA Broadcast</a> — только если
                  нужны размытие фона, автокадрирование или другие AI-эффекты.
                  Нужна совместимая NVIDIA RTX-видеокарта и актуальный драйвер.
                </li>
              </ul>
              <div className="docs-note">
                Для стабильных 60 FPS начните с 720p60, подключите ПК к роутеру
                кабелем и не включайте режим энергосбережения на телефоне.
              </div>
            </section>

            <section id="step-1">
              <span className="docs-step-label">Шаг 1 · один раз</span>
              <h2>Установите и настройте OBS Studio</h2>
              <ol>
                <li>
                  Скачайте OBS с <a href={obsDownloadUrl}>официального сайта</a>,
                  установите и запустите его хотя бы один раз.
                </li>
                <li>
                  Откройте <code>Tools → WebSocket Server Settings</code>.
                </li>
                <li>
                  Включите <code>Enable WebSocket server</code>, оставьте порт{" "}
                  <code>4455</code>, включите авторизацию и задайте пароль.
                </li>
                <li>
                  Откройте <code>Settings → Video</code>. Для рекомендуемого
                  режима выберите <code>1280×720</code> и{" "}
                  <code>Common FPS Values → 60</code>.
                </li>
              </ol>
              <p>
                Отдельно устанавливать obs-websocket для OBS 28 и новее не
                требуется.
              </p>
            </section>

            <section id="step-2">
              <span className="docs-step-label">Шаг 2 · один раз</span>
              <h2>Запустите ShuviDoulaCamera</h2>
              <ol>
                <li>
                  <a href={releaseLinks.desktop}>Скачайте portable ZIP</a> и
                  полностью распакуйте его в отдельную папку.
                </li>
                <li>
                  Запустите <code>ShuviDoulaCamera.exe</code>. Установка .NET не
                  нужна.
                </li>
                <li>
                  Если Windows SmartScreen покажет «Неизвестный издатель»,
                  сверяйте файл с{" "}
                  <a href={releaseLinks.checksum}>опубликованным SHA-256</a>.
                  Текущая сборка пока не подписана сертификатом.
                </li>
                <li>
                  В блоке OBS оставьте host <code>127.0.0.1</code>, порт{" "}
                  <code>4455</code> и введите пароль из OBS.
                </li>
                <li>
                  Нажмите <strong>Сохранить</strong>, затем{" "}
                  <strong>Проверить OBS</strong>. Дождитесь зелёного сообщения об
                  успешном подключении.
                </li>
              </ol>

              <div className="docs-note">
                ZIP из GitHub Release уже содержит адрес этой PWA и signaling.
                Если вы собрали ShuviDoulaCamera самостоятельно, укажите Public PWA URL
                без <code>/send</code> и точный WSS endpoint{" "}
                <code>
                  {configuredSignalUrl || "wss://YOUR-WORKER.workers.dev/connect"}
                </code>
                .
              </div>
            </section>

            <section id="step-3">
              <span className="docs-step-label">Шаг 3 · каждый запуск</span>
              <h2>Создайте комнату и подключите телефон</h2>
              <ol>
                <li>
                  В ShuviDoulaCamera нажмите <strong>Новая комната</strong>.
                </li>
                <li>
                  Отсканируйте появившийся QR обычной камерой телефона и
                  откройте ссылку в Safari или Chrome.
                </li>
                <li>
                  До запуска камеры выберите профиль. Рекомендуемый вариант —{" "}
                  <strong>Плавно · 720p60</strong>.
                </li>
                <li>
                  Нажмите <strong>Включить камеру</strong> и разрешите доступ.
                  Звук приложение не запрашивает.
                </li>
              </ol>
              <p>
                Не создавайте новую комнату после сканирования: новый QR
                заменит старые ключи. Если QR неудобен, вставьте полную ссылку
                или код <code>ROOM.SECRET</code> на{" "}
                <a href={`${siteLinks.home}#pair`}>главной странице</a>.
              </p>
            </section>

            <section id="step-4">
              <span className="docs-step-label">Шаг 4 · каждый запуск</span>
              <h2>Запустите OBS Virtual Camera</h2>
              <ol>
                <li>
                  В ShuviDoulaCamera нажмите{" "}
                  <strong>Запустить виртуальную камеру</strong>.
                </li>
                <li>
                  Приложение создаст сцену <code>ShuviDoulaCamera</code>, добавит Browser
                  Source, переключит OBS на эту сцену и запустит Virtual Camera.
                </li>
                <li>
                  Проверьте изображение в preview OBS. На телефоне статус должен
                  смениться с <strong>ЖДЁМ OBS</strong> на{" "}
                  <strong>LIVE</strong>.
                </li>
              </ol>
              <p>
                Без NVIDIA Broadcast в Zoom, Discord или браузере сразу
                выбирайте устройство <strong>OBS Virtual Camera</strong>.
              </p>
            </section>

            <section id="step-5">
              <span className="docs-step-label">Шаг 5 · необязательно</span>
              <h2>Добавьте NVIDIA Broadcast</h2>
              <ol>
                <li>Сначала запустите OBS Virtual Camera.</li>
                <li>
                  Откройте NVIDIA Broadcast → <strong>Camera</strong>.
                </li>
                <li>
                  В качестве источника выберите{" "}
                  <strong>OBS Virtual Camera</strong>, затем выставьте{" "}
                  <strong>1280×720 · 60 FPS</strong>, если этот режим доступен,
                  и включите нужные эффекты.
                </li>
                <li>
                  В конечной программе выберите уже{" "}
                  <strong>Camera (NVIDIA Broadcast)</strong>.
                </li>
              </ol>
              <div className="inline-flow">
                <span>Телефон</span>
                <i>→</i>
                <span>OBS Virtual Camera</span>
                <i>→</i>
                <span>NVIDIA Broadcast</span>
                <i>→</i>
                <span>Zoom / Discord</span>
              </div>
            </section>

            <section id="install-pwa">
              <span className="docs-step-label">Дополнительно</span>
              <h2>Установите PWA на телефон</h2>
              <p>
                Установка не обязательна. На iPhone откройте сайт именно в
                Safari, нажмите «Поделиться» → «На экран “Домой”». На Android
                откройте меню Chrome → «Установить приложение».
              </p>
              <InstallPwaButton fallbackTargetId="install-pwa" />
            </section>

            <section id="problems">
              <span className="docs-step-label">Диагностика</span>
              <h2>Если что-то не работает</h2>
              <div className="troubleshooting-list">
                <details>
                  <summary>ShuviDoulaCamera не подключается к OBS</summary>
                  <p>
                    Убедитесь, что OBS запущен, WebSocket Server включён, host —
                    127.0.0.1, порт — 4455, а пароль совпадает. После изменения
                    настроек OBS нажмите «Проверить OBS» ещё раз.
                  </p>
                </details>
                <details>
                  <summary>Телефон показывает «ЖДЁМ OBS»</summary>
                  <p>
                    Камера телефона уже работает, но receiver ещё не подключён.
                    Нажмите «Запустить виртуальную камеру» и не создавайте новую
                    комнату после сканирования QR.
                  </p>
                </details>
                <details>
                  <summary>В OBS чёрный экран</summary>
                  <p>
                    Оставьте страницу камеры открытой, не блокируйте телефон,
                    разрешите OBS доступ через Windows Firewall для частной
                    сети и отключите guest Wi‑Fi/client isolation.
                  </p>
                </details>
                <details>
                  <summary>Камера не появляется в NVIDIA Broadcast</summary>
                  <p>
                    Сначала запустите OBS Virtual Camera, затем перезапустите
                    NVIDIA Broadcast. Если Virtual Camera отсутствует и в OBS,
                    восстановите компонент через официальный установщик OBS.
                  </p>
                </details>
                <details>
                  <summary>Фактический FPS ниже 60</summary>
                  <p>
                    Смотрите реальный FPS на экране телефона. Выберите 720p60,
                    добавьте света, используйте Wi‑Fi 5/6, Ethernet на ПК и
                    временно отключите тяжёлые эффекты NVIDIA.
                  </p>
                </details>
                <details>
                  <summary>После блокировки iPhone поток остановился</summary>
                  <p>
                    iOS приостанавливает камеру, когда Safari/PWA уходит в фон
                    или экран блокируется. Верните ShuviDoulaCamera на экран и снова
                    включите камеру.
                  </p>
                </details>
              </div>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
