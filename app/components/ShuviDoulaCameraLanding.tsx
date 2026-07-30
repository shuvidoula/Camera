"use client";

import { useMemo, useState } from "react";
import { InstallPwaButton } from "./InstallPwaButton";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import {
  normalizeSignalUrl,
  parsePairingCode,
  serializePairingHash,
} from "../lib/pairing";
import {
  configuredSignalUrl,
  releaseLinks,
  siteLinks,
} from "../lib/site";

const SIGNAL_STORAGE_KEY = "shuvidoulacamera.signal-url";
const LEGACY_SIGNAL_STORAGE_KEY = "phonecam.signal-url";

const setupSteps = [
  {
    number: "01",
    title: "Установите OBS Studio",
    text: "Откройте Tools → WebSocket Server Settings, включите сервер, оставьте порт 4455 и задайте пароль.",
    tag: "Один раз",
  },
  {
    number: "02",
    title: "Скачайте ShuviDoulaCamera",
    text: "Распакуйте portable ZIP и запустите ShuviDoulaCamera.exe. Устанавливать .NET отдельно не нужно.",
    tag: "Windows 10/11",
  },
  {
    number: "03",
    title: "Подключите приложение к OBS",
    text: "Введите пароль WebSocket, нажмите «Сохранить», затем «Проверить OBS». Адреса сервиса уже лежат в официальном ZIP.",
    tag: "30 секунд",
  },
];

const dailySteps = [
  {
    number: "1",
    title: "Новая комната",
    text: "Откройте ShuviDoulaCamera и нажмите «Новая комната». На экране появится защищённый QR.",
  },
  {
    number: "2",
    title: "Сканируйте QR",
    text: "Откройте ссылку камерой iPhone или Android, выберите 720p60 и разрешите доступ к камере.",
  },
  {
    number: "3",
    title: "Включите камеру",
    text: "На телефоне нажмите «Включить камеру» и держите страницу открытой. Статус сменится с «ЖДЁМ OBS» на LIVE.",
  },
  {
    number: "4",
    title: "Запустите Virtual Camera",
    text: "В ShuviDoulaCamera нажмите «Запустить виртуальную камеру». Сцена и Browser Source создадутся автоматически.",
  },
  {
    number: "5",
    title: "Добавьте эффекты NVIDIA",
    text: "В NVIDIA Broadcast выберите OBS Virtual Camera, а в Zoom или Discord — Camera (NVIDIA Broadcast).",
  },
];

const faqs = [
  {
    question: "Что именно скачивается по кнопке?",
    answer:
      "ShuviDoulaCamera — Windows-модуль сопряжения и управления OBS. Он создаёт QR, добавляет поток в OBS и запускает OBS Virtual Camera. Небольшой интернет-сервис сопряжения разворачивает владелец проекта один раз; видео через него не проходит.",
  },
  {
    question: "Видео отправляется в облако?",
    answer:
      "Нет. Сервер передаёт только технические данные, необходимые устройствам для знакомства. Само видео шифруется WebRTC и в обычной домашней сети идёт напрямую между телефоном и компьютером.",
  },
  {
    question: "Обязательно ли устанавливать PWA?",
    answer:
      "Нет, камера работает и в Safari или Chrome. Установка на домашний экран просто даёт отдельную иконку и убирает лишние элементы браузера.",
  },
  {
    question: "Почему вместо 60 FPS отображается меньше?",
    answer:
      "60 FPS — запрашиваемый режим, а не программная подделка кадров. Начните с 720p60, используйте хорошее освещение, Wi‑Fi 5/6 и кабель Ethernet для ПК. Итог зависит от камеры, температуры телефона, сети, OBS и эффектов NVIDIA.",
  },
  {
    question: "Почему ShuviDoulaCamera не видит OBS?",
    answer:
      "Запустите OBS, откройте Tools → WebSocket Server Settings, включите сервер, проверьте порт 4455 и тот же пароль в обоих приложениях. Для локального OBS host должен быть 127.0.0.1.",
  },
  {
    question: "Работает ли звук с телефона?",
    answer:
      "В текущей версии передаётся только камера. Микрофон телефона намеренно не запрашивается, чтобы не создавать эхо и лишние разрешения.",
  },
];

function defaultSignalUrl(): string {
  if (configuredSignalUrl) {
    return configuredSignalUrl;
  }
  if (typeof window !== "undefined") {
    try {
      const stored =
        localStorage.getItem(SIGNAL_STORAGE_KEY) ??
        localStorage.getItem(LEGACY_SIGNAL_STORAGE_KEY);
      if (stored) {
        return normalizeSignalUrl(stored);
      }
    } catch {
      // Storage can be unavailable in strict private-browsing modes.
    }
  }
  if (
    typeof window !== "undefined" &&
    /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  ) {
    return "ws://localhost:8787/connect";
  }
  return "";
}

export function ShuviDoulaCameraLanding() {
  const [pairingCode, setPairingCode] = useState("");
  const [signalUrl, setSignalUrl] = useState(defaultSignalUrl);
  const [error, setError] = useState("");

  const signalHint = useMemo(
    () =>
      signalUrl
        ? "Адрес уже добавлен владельцем этой PWA."
        : "Скопируйте WSS-адрес из ShuviDoulaCamera.",
    [signalUrl],
  );

  function connect() {
    setError("");

    const trimmed = pairingCode.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const url = new URL(trimmed);
        if (!url.hash) {
          throw new Error();
        }
        window.location.assign(url.toString());
        return;
      } catch {
        setError("Ссылка подключения повреждена.");
        return;
      }
    }

    const config = parsePairingCode(trimmed, signalUrl);
    if (!config) {
      setError(
        "Введите код вида ROOM.SECRET или вставьте полную ссылку из приложения на ПК.",
      );
      return;
    }

    try {
      localStorage.setItem(SIGNAL_STORAGE_KEY, normalizeSignalUrl(signalUrl));
      const target = new URL("send/", window.location.href);
      target.hash = serializePairingHash(config).slice(1);
      window.location.assign(target.toString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Проверьте адрес сервера.");
    }
  }

  return (
    <>
      <SiteHeader />

      <main>
        <section className="shell hero">
          <div>
            <span className="eyebrow">PWA + Windows + OBS</span>
            <h1>
              Телефон — ваша камера. <span>Без проводов.</span>
            </h1>
            <p className="hero-copy">
              Полный комплект для iPhone и Android: установите приложение для
              ПК, сканируйте QR и получите камеру в OBS, NVIDIA Broadcast,
              Discord, Zoom или любой другой программе.
            </p>

            <div className="hero-actions">
              <a
                className="primary-button button-auto"
                href={releaseLinks.desktop}
              >
                Скачать для Windows
                <span aria-hidden="true">↓</span>
              </a>
              <a className="secondary-button button-auto" href="#pair">
                Уже установлено — подключить
              </a>
            </div>

            <div className="download-caption">
              <span>Windows 10/11 x64</span>
              <span>Portable ZIP</span>
              <span>Без отдельного .NET</span>
            </div>

            <div className="flow-line" aria-label="Схема подключения">
              <span className="flow-node">PHONE</span>
              <span className="flow-arrow">→</span>
              <span className="flow-node">WEBRTC</span>
              <span className="flow-arrow">→</span>
              <span className="flow-node">OBS CAM</span>
              <span className="flow-arrow">→</span>
              <span className="flow-node">NVIDIA</span>
            </div>
          </div>

          <aside className="pair-card" id="pair" aria-labelledby="pair-title">
            <div className="card-header">
              <p className="card-kicker">Подключить телефон</p>
              <h2 id="pair-title">Введите код с компьютера</h2>
            </div>
            <div className="card-body">
              <div className="field">
                <label htmlFor="pairing-code">Код или полная ссылка</label>
                <input
                  autoCapitalize="none"
                  autoComplete="off"
                  className="input"
                  id="pairing-code"
                  inputMode="text"
                  onChange={(event) => setPairingCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      connect();
                    }
                  }}
                  placeholder="ROOM.SECRET"
                  spellCheck={false}
                  value={pairingCode}
                />
                <span className="field-hint">
                  Проще всего отсканировать QR в ShuviDoulaCamera.
                </span>
              </div>

              <details className="advanced-settings">
                <summary>Адрес сервера сопряжения</summary>
                <div className="field">
                  <label htmlFor="signal-url">Защищённый WSS-адрес</label>
                  <input
                    autoCapitalize="none"
                    autoComplete="off"
                    className="input"
                    id="signal-url"
                    onChange={(event) => setSignalUrl(event.target.value)}
                    placeholder="wss://signal.example.com/connect"
                    spellCheck={false}
                    value={signalUrl}
                  />
                  <span className="field-hint">{signalHint}</span>
                </div>
              </details>

              {error ? (
                <p className="error-line" role="alert">
                  {error}
                </p>
              ) : null}

              <button className="primary-button" onClick={connect} type="button">
                Подключить камеру
                <span aria-hidden="true">→</span>
              </button>

              <div className="privacy-note">
                <span className="privacy-icon" aria-hidden="true">
                  ✓
                </span>
                <span>
                  Видео защищено WebRTC и не хранится на сервере. Секрет
                  подключения находится только в QR и ссылке.
                </span>
              </div>
            </div>
          </aside>
        </section>

        <section className="shell requirement-grid" aria-label="Что понадобится">
          <article>
            <span>01</span>
            <h2>Телефон</h2>
            <p>iPhone с Safari или Android с Chrome.</p>
          </article>
          <article>
            <span>02</span>
            <h2>Компьютер</h2>
            <p>Windows 10/11 x64 и обычная домашняя сеть.</p>
          </article>
          <article>
            <span>03</span>
            <h2>OBS Studio</h2>
            <p>OBS 28+ с Browser Source и Virtual Camera.</p>
          </article>
          <article>
            <span>04</span>
            <h2>NVIDIA</h2>
            <p>Необязательно — AI-эффекты на совместимой RTX-видеокарте.</p>
          </article>
        </section>

        <section className="shell content-section" id="download">
          <div className="section-heading">
            <span className="section-kicker">Комплект для ПК</span>
            <h2>Одна загрузка вместо ручной настройки OBS</h2>
            <p>
              ShuviDoulaCamera — это Windows-компаньон: он создаёт комнату и QR,
              настраивает сцену OBS и запускает виртуальную камеру.
            </p>
          </div>

          <div className="download-card">
            <div className="download-icon" aria-hidden="true">
              PC
            </div>
            <div className="download-copy">
              <span className="download-overline">Последняя версия</span>
              <h3>ShuviDoulaCamera</h3>
              <p>Portable · Windows 10/11 x64 · self-contained</p>
            </div>
            <div className="download-actions">
              <a
                className="primary-button button-auto"
                href={releaseLinks.desktop}
              >
                Скачать ZIP
              </a>
              <div>
                <a href={releaseLinks.checksum}>SHA-256</a>
                <a href={releaseLinks.releases}>Все версии</a>
              </div>
            </div>
          </div>

          <div className="info-callout">
            <strong>Почему не «скачать сервер»?</strong>
            <span>
              На ПК скачивается приложение сопряжения. Сам небольшой
              signaling-сервис уже настроен владельцем PWA и передаёт только
              служебные сообщения — не видеопоток.
            </span>
          </div>
        </section>

        <section className="shell content-section" id="setup">
          <div className="section-heading split-heading">
            <div>
              <span className="section-kicker">Установка один раз</span>
              <h2>Подготовьте систему за несколько минут</h2>
            </div>
            <a className="text-link" href={siteLinks.guide}>
              Открыть подробную инструкцию →
            </a>
          </div>

          <div className="setup-grid">
            {setupSteps.map((step) => (
              <article className="setup-card" key={step.number}>
                <div className="step-topline">
                  <span className="step-number">{step.number}</span>
                  <span className="step-tag">{step.tag}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="workflow-section" id="how-it-works">
          <div className="shell">
            <div className="section-heading">
              <span className="section-kicker">Каждый запуск</span>
              <h2>От QR до виртуальной камеры — пять действий</h2>
              <p>
                После первой настройки адреса сохраняются, а OBS можно запустить
                прямо из ShuviDoulaCamera.
              </p>
            </div>

            <ol className="timeline">
              {dailySteps.map((step) => (
                <li key={step.number}>
                  <span className="timeline-number">{step.number}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="shell content-section pipeline-section">
          <div className="section-heading">
            <span className="section-kicker">Маршрут изображения</span>
            <h2>Каждый компонент выполняет одну понятную задачу</h2>
          </div>
          <div className="pipeline" aria-label="Архитектура ShuviDoulaCamera">
            <article>
              <span>01 · PHONE</span>
              <strong>PWA Camera</strong>
              <small>Снимает видео</small>
            </article>
            <i aria-hidden="true">→</i>
            <article>
              <span>02 · LINK</span>
              <strong>WebRTC</strong>
              <small>Шифрует и передаёт</small>
            </article>
            <i aria-hidden="true">→</i>
            <article>
              <span>03 · PC</span>
              <strong>OBS Virtual Camera</strong>
              <small>Становится веб-камерой</small>
            </article>
            <i aria-hidden="true">→</i>
            <article>
              <span>04 · AI</span>
              <strong>NVIDIA Broadcast</strong>
              <small>Добавляет эффекты</small>
            </article>
          </div>
        </section>

        <section className="shell content-section install-section" id="install-phone">
          <div>
            <span className="section-kicker">PWA на телефоне</span>
            <h2>Добавьте ShuviDoulaCamera на домашний экран</h2>
            <p>
              Установка необязательна, но так камера открывается отдельным
              приложением. На iPhone используйте Safari → «Поделиться» → «На
              экран “Домой”». На Android — меню Chrome → «Установить
              приложение».
            </p>
          </div>
          <InstallPwaButton />
        </section>

        <section className="shell content-section faq-section" id="faq">
          <div className="section-heading">
            <span className="section-kicker">Помощь</span>
            <h2>Частые вопросы</h2>
          </div>
          <div className="faq-list">
            {faqs.map((faq) => (
              <details key={faq.question}>
                <summary>{faq.question}</summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="shell final-cta">
          <div>
            <span className="section-kicker">Готово к первому запуску</span>
            <h2>Скачайте приложение для ПК и откройте камеру телефона.</h2>
          </div>
          <div className="final-actions">
            <a
              className="primary-button button-auto"
              href={releaseLinks.desktop}
            >
              Скачать ShuviDoulaCamera
            </a>
            <a className="secondary-button button-auto" href={siteLinks.guide}>
              Читать инструкцию
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
