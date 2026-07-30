import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import { releaseLinks, siteLinks } from "../lib/site";

export const metadata: Metadata = {
  title: "Развёртывание на GitHub",
  description:
    "Пошаговая публикация ShuviDoulaCamera: GitHub Pages, Cloudflare signaling и Windows Release.",
};

export default function GithubSetupPage() {
  return (
    <>
      <SiteHeader />
      <main className="docs-main">
        <header className="shell docs-hero github-hero">
          <span className="eyebrow">Страница владельца проекта</span>
          <h1>Разверните весь ShuviDoulaCamera в своём GitHub</h1>
          <p>
            Репозиторий уже содержит автоматические сборки для PWA, сервера
            сопряжения и Windows ZIP. Ниже — порядок первой публикации без
            ручного редактирования собранных файлов.
          </p>
          <div className="hero-actions">
            <a
              className="primary-button button-auto"
              href={releaseLinks.repository}
            >
              Открыть репозиторий
            </a>
            <a className="secondary-button button-auto" href="#owner-checklist">
              Начать развёртывание
            </a>
          </div>
        </header>

        <div className="shell owner-layout" id="owner-checklist">
          <section className="owner-intro">
            <span className="section-kicker">Итоговая схема</span>
            <h2>Три публикации из одного репозитория</h2>
            <div className="owner-stack">
              <article>
                <span>01</span>
                <strong>GitHub Pages</strong>
                <p>PWA, инструкция и форма подключения для телефона.</p>
              </article>
              <article>
                <span>02</span>
                <strong>Cloudflare Worker</strong>
                <p>Маленький WSS-сервис, который знакомит телефон и OBS.</p>
              </article>
              <article>
                <span>03</span>
                <strong>GitHub Release</strong>
                <p>Публичный portable ZIP с ShuviDoulaCamera для Windows.</p>
              </article>
            </div>
          </section>

          <article className="owner-steps">
            <section>
              <span className="docs-step-label">Шаг 1</span>
              <h2>Создайте репозиторий и загрузите проект</h2>
              <ol>
                <li>Создайте новый репозиторий на своём GitHub.</li>
                <li>Загрузите в него весь проект без папок сборки.</li>
                <li>
                  Основной веткой должна быть <code>main</code>.
                </li>
              </ol>
              <p>
                Не добавляйте готовый EXE в Git: self-contained файл слишком
                большой. Windows-сборка будет храниться в GitHub Releases.
              </p>
            </section>

            <section>
              <span className="docs-step-label">Шаг 2</span>
              <h2>Добавьте доступ к Cloudflare</h2>
              <p>
                В GitHub откройте{" "}
                <code>Settings → Secrets and variables → Actions → Secrets</code>{" "}
                и создайте:
              </p>
              <div className="config-table">
                <div>
                  <code>CLOUDFLARE_API_TOKEN</code>
                  <span>API token с правом редактирования Workers.</span>
                </div>
                <div>
                  <code>CLOUDFLARE_ACCOUNT_ID</code>
                  <span>ID вашего аккаунта Cloudflare.</span>
                </div>
              </div>
            </section>

            <section>
              <span className="docs-step-label">Шаг 3</span>
              <h2>Опубликуйте сервер сопряжения</h2>
              <ol>
                <li>
                  Откройте{" "}
                  <code>Actions → Check and deploy ShuviDoulaCamera signaling</code>.
                </li>
                <li>
                  Нажмите <strong>Run workflow</strong>, включите параметр{" "}
                  <strong>deploy</strong> и дождитесь зелёного результата.
                </li>
                <li>
                  В summary workflow скопируйте готовый WSS endpoint. Если
                  смотрите обычный лог Wrangler, замените{" "}
                  <code>https://</code> на <code>wss://</code> и добавьте{" "}
                  <code>/connect</code>:
                  <br />
                  <code>wss://your-worker.workers.dev/connect</code>.
                </li>
              </ol>
            </section>

            <section>
              <span className="docs-step-label">Шаг 4</span>
              <h2>Настройте переменные репозитория</h2>
              <p>
                В <code>Settings → Secrets and variables → Actions → Variables</code>{" "}
                добавьте:
              </p>
              <div className="config-table">
                <div>
                  <code>SHUVIDOULACAMERA_SIGNALING_URL</code>
                  <span>Точный WSS-адрес Worker с окончанием /connect.</span>
                </div>
                <div>
                  <code>SHUVIDOULACAMERA_PUBLIC_PWA_URL</code>
                  <span>
                    Необязательно: собственный домен PWA. Для обычного GitHub
                    Pages адрес вычисляется автоматически.
                  </span>
                </div>
              </div>
              <p>
                Эти же значения попадут в Windows ZIP при создании Release,
                поэтому пользователю не придётся вручную копировать адреса.
              </p>
            </section>

            <section>
              <span className="docs-step-label">Шаг 5</span>
              <h2>Включите GitHub Pages</h2>
              <ol>
                <li>
                  Откройте <code>Settings → Pages</code>.
                </li>
                <li>
                  В <code>Build and deployment → Source</code> выберите{" "}
                  <strong>GitHub Actions</strong>.
                </li>
                <li>
                  Запустите{" "}
                  <code>Actions → Deploy ShuviDoulaCamera PWA to GitHub Pages</code>{" "}
                  вручную или отправьте изменения в <code>main</code>.
                </li>
                <li>
                  Откройте опубликованный адрес и проверьте главную страницу.
                </li>
              </ol>
            </section>

            <section id="publish-release">
              <span className="docs-step-label">Шаг 6</span>
              <h2>Создайте Windows Release</h2>
              <ol>
                <li>
                  Убедитесь, что переменная{" "}
                  <code>SHUVIDOULACAMERA_SIGNALING_URL</code> уже создана.
                </li>
                <li>
                  Откройте{" "}
                  <code>Actions → Publish ShuviDoulaCamera Windows release</code>.
                </li>
                <li>
                  Нажмите <strong>Run workflow</strong> и укажите версию,
                  например <code>v0.1.0</code>.
                </li>
                <li>
                  Workflow проверит тесты, соберёт portable ZIP, добавит
                  настройки PWA/WSS, SHA-256 и создаст GitHub Release.
                </li>
              </ol>
              <div className="docs-note">
                Кнопка «Скачать для Windows» на PWA всегда ведёт на файл{" "}
                <code>ShuviDoulaCamera-win-x64.zip</code> из последнего Release.
                После первой публикации менять ссылку вручную не нужно.
              </div>
            </section>

            <section>
              <span className="docs-step-label">Шаг 7</span>
              <h2>Финальная проверка</h2>
              <ul className="check-list">
                <li>PWA открывается по HTTPS и предлагает доступ к камере.</li>
                <li>Кнопка Windows скачивает ZIP, а не страницу ошибки 404.</li>
                <li>
                  В распакованной папке есть{" "}
                  <code>shuvidoulacamera.defaults.json</code>.
                </li>
                <li>ShuviDoulaCamera показывает правильные Public PWA URL и WSS URL.</li>
                <li>QR открывает sender, а OBS получает LIVE-видео.</li>
              </ul>
              <div className="hero-actions">
                <a
                  className="primary-button button-auto"
                  href={siteLinks.guide}
                >
                  Проверить по инструкции пользователя
                </a>
                <a
                  className="secondary-button button-auto"
                  href={releaseLinks.releases}
                >
                  Открыть Releases
                </a>
              </div>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
