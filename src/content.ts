import { mount } from "svelte";
import ZapOverlay from "./ZapOverlay.svelte";
import {
  buildDarkModeCSS,
  createDarkModeStyleElement,
  fetchBrowserStorage,
  generateShortId,
  getBlacklist,
  getConfig,
  urlToID,
} from "./utils";

const darkModeStyle = createDarkModeStyleElement();

const shadowHost = document.createElement("div");
shadowHost.style.position = "fixed";
shadowHost.style.zIndex = Number.MAX_SAFE_INTEGER.toString();
shadowHost.style.left = "0";
shadowHost.style.top = "0";
shadowHost.style.pointerEvents = "none";
shadowHost.id = "dark-mode-" + generateShortId();

fetchBrowserStorage(["sites", "configs", "blacklists"]).then(
  ({ sites, configs, blacklists }) => {
    const host = urlToID(location);
    if (!sites.includes(host)) return;
    darkModeStyle.innerHTML = buildDarkModeCSS(getConfig(configs, host), [
      `#${shadowHost.id}`,
      ...getBlacklist(blacklists, host),
    ]);
    document.documentElement.appendChild(darkModeStyle);
  },
);

const shadowRoot = shadowHost.attachShadow({ mode: "open" });

shadowRoot.innerHTML = `
  <style>
    /* @import "tailwindcss"; */
    :host {
      --spacing: 4px;
      --text-xs: 0.75em;
      --text-sm: 0.875em;
      --text-base: 1em;
      --text-lg: 1.125em;
      --text-xl: 1.25em;
      --text-2xl: 1.5em;
      --text-3xl: 1.875em;
      --text-4xl: 2.25em;
      --text-5xl: 3em;
      --text-6xl: 3.75em;
      --text-7xl: 4.5em;
      --text-8xl: 6em;
      --text-9xl: 8em;
    }
  </style>
`;

function mountOverlay() {
  document.body.appendChild(shadowHost);
  mount(ZapOverlay, { target: shadowRoot, props: { shadowId: shadowHost.id } });
}

if (document.body) {
  mountOverlay();
} else {
  document.addEventListener("DOMContentLoaded", mountOverlay, { once: true });
}
