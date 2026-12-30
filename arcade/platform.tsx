import { For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Member } from "./member";
import "./platform.css";

const links = [
  ["/play", "Online", "⚡︎"],
  ["/social", "Friends", "♥"],
  ["/social?tab=forums", "Forums", "✎"],
  ["/studio", "Studio", "▶︎"],
  ["/events", "Events", "★"],
  ["/shop", "Shop", "✦"],
  ["/profile", "Profile", "☺"]
];
export function Sections() {
  const current = location.pathname + location.search;
  return (
    <nav class="ng-strip" aria-label="Explore NGG">
      <div>
        <For each={links}>
          {([url, name, icon]) => (
            <a
              href={url}
              target="_self"
              aria-current={
                url === current || (url === location.pathname && !current.includes("tab="))
                  ? "page"
                  : undefined
              }
            >
              <span aria-hidden="true">{icon}</span>
              {name}
            </a>
          )}
        </For>
      </div>
    </nav>
  );
}
export function Platform(p: { children?: JSX.Element }) {
  return (
    <div class="ng-platform">
      <header class="ng-head">
        <a href="/" class="lobby-logo" target="_self">
          NGG<span>.GG</span>
        </a>
        <a href="/#games" target="_self">
          All games
        </a>
        <a href="/social?tab=messages" target="_self">
          Inbox
        </a>
        <Member />
      </header>
      <Sections />
      <main class="ng-content">{p.children}</main>
    </div>
  );
}
export { Originals } from "./originals";
