import { releaseLinks, siteLinks } from "../lib/site";

export function SiteHeader() {
  return (
    <header className="shell topbar marketing-topbar">
      <a className="brand" href={siteLinks.home} aria-label="ShuviDoulaCamera — главная">
        <span className="brand-mark" aria-hidden="true" />
        <span>ShuviDoulaCamera</span>
      </a>

      <nav className="site-nav" aria-label="Основная навигация">
        <a href={`${siteLinks.home}#setup`}>Установка</a>
        <a href={siteLinks.guide}>Инструкция</a>
        <a href={siteLinks.github}>Для GitHub</a>
        <a href={releaseLinks.repository}>Исходный код</a>
      </nav>

      <a className="mobile-guide-link" href={siteLinks.guide}>
        Инструкция
      </a>
      <a className="header-download" href={releaseLinks.desktop}>
        Скачать для Windows
      </a>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="shell site-footer">
      <div>
        <a className="brand" href={siteLinks.home}>
          <span className="brand-mark" aria-hidden="true" />
          <span>ShuviDoulaCamera</span>
        </a>
        <p>Телефон → WebRTC → OBS → NVIDIA Broadcast.</p>
      </div>
      <nav aria-label="Ссылки в подвале">
        <a href={siteLinks.guide}>Инструкция</a>
        <a href={siteLinks.github}>Развернуть на GitHub</a>
        <a href={releaseLinks.releases}>Все версии</a>
        <a href={releaseLinks.repository}>GitHub</a>
      </nav>
    </footer>
  );
}
