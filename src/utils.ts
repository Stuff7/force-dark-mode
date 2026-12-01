import type { Attachment } from "svelte/attachments";

export type Config = {
  css: {
    invert: number;
    brightness: number;
    contrast: number;
    hueRotate: number;
    saturation: number;
    preserveImages: boolean;
  };
};

export type Storage = {
  sites: string[];
  blacklists: Record<string, string[]>;
  configs: Record<string, Config>;
  commandKey: string;
};

export type StorageChanges = {
  [K in keyof Storage]?: {
    oldValue: Storage[K];
    newValue: Storage[K];
  };
};

export function urlToID(url: Location | URL) {
  return url.protocol.startsWith("http") ? url.host : url.pathname;
}

export function getBlacklist(
  blacklists: Storage["blacklists"],
  host = urlToID(location),
) {
  if (!blacklists[host]) blacklists[host] = [];
  return blacklists[host];
}

export function getInvertConfigPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 100,
      contrast: 100,
      hueRotate: 180,
      saturation: 100,
      preserveImages: true,
    },
  };
}

export function getDimmedConfigPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 80,
      contrast: 90,
      hueRotate: 0,
      saturation: 100,
      preserveImages: true,
    },
  };
}

export function getSolarizedPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 90,
      contrast: 95,
      hueRotate: 10,
      saturation: 85,
      preserveImages: true,
    },
  };
}

export function getHighContrastPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 120,
      contrast: 150,
      hueRotate: 0,
      saturation: 120,
      preserveImages: true,
    },
  };
}

export function getNightOwlPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 70,
      contrast: 110,
      hueRotate: 200,
      saturation: 90,
      preserveImages: true,
    },
  };
}

export function getSepiaMoodPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 95,
      contrast: 100,
      hueRotate: 30,
      saturation: 80,
      preserveImages: true,
    },
  };
}

export function getUltraDimPreset(): Config {
  return {
    css: {
      invert: 100,
      brightness: 60,
      contrast: 85,
      hueRotate: 0,
      saturation: 70,
      preserveImages: true,
    },
  };
}

export function getDefaultConfig() {
  return getInvertConfigPreset();
}

export function buildDarkModeCSS(
  config: Config,
  excludeSelectors: string[] = [],
) {
  const {
    invert,
    brightness,
    contrast,
    hueRotate,
    saturation,
    preserveImages,
  } = config.css;

  const blacklist = [
    ...(preserveImages
      ? ["img", "picture", "video", '[style*="background-image"]']
      : []),
    ...excludeSelectors,
  ];

  const isBlacklist = `:is(${blacklist.join(", ")})`;

  const unnestedBlacklist = blacklist
    .map((selector) => `${selector}:not(${isBlacklist} ${isBlacklist})`)
    .join(", ");

  return `
    html {
      filter:
        invert(${invert}%)
        brightness(${brightness}%)
        contrast(${contrast}%)
        hue-rotate(${hueRotate}deg)
        saturate(${saturation}%)
      !important;
    }

    ${unnestedBlacklist} {
      filter:
        invert(${invert}%)
        contrast(${(100 / contrast) * 100}%)
        saturate(${(100 / saturation) * 100}%)
        hue-rotate(${-hueRotate}deg)
        brightness(${(100 / brightness) * 100}%)
      !important;
    }
  `;
}

export function createDarkModeStyleElement(): HTMLStyleElement {
  const existing = document.getElementById(
    "dark-mode-style",
  ) as HTMLStyleElement | null;
  if (existing) return existing;

  const style = document.createElement("style");
  style.id = "dark-mode-style";
  style.dataset.darkMode = "";
  style.setAttribute("type", "text/css");
  return style;
}

export function getConfig(
  configs: Storage["configs"],
  host = urlToID(location),
) {
  if (!configs[host]) configs[host] = getDefaultConfig();
  return configs[host];
}

type StorageResult<T> = {
  [K in keyof T]: T[K];
};

const defaultStorage: {
  [K in keyof Storage]: () => Storage[K];
} = {
  blacklists: () => ({}),
  configs: () => ({}),
  sites: () => [],
  commandKey: () => "",
};

type BrowserStorageFetchResult<K extends keyof Storage> =
  | StorageResult<Storage>
  | StorageResult<Pick<Storage, K>>;

export async function fetchBrowserStorage<K extends keyof Storage>(
  keys?: K | K[],
): Promise<BrowserStorageFetchResult<K>> {
  const result = (await browser.storage.sync.get(
    keys,
  )) as BrowserStorageFetchResult<K>;

  if (typeof keys === "string") {
    if (result[keys] == null) result[keys] = defaultStorage[keys]?.();
  } else if (keys) {
    for (const k of keys) {
      if (result[k] == null) result[k] = defaultStorage[k]?.();
    }
  }

  return result;
}

export async function setBrowserStorage(data: Partial<Storage>) {
  await browser.storage.sync.set(data);
}

export function getElementByIdOrThrow<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw `[dark-mode]: Could not find element with id ${id}`;
  }

  return element as T;
}

export function generateShortId(length = 8) {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  return Array.from(array, (x) => chars[x % chars.length]).join("");
}

export async function toggleSite(url: string) {
  let { sites } = await fetchBrowserStorage("sites");

  const enabled = sites.includes(url);
  if (enabled) {
    sites = sites.filter((s) => s !== url);
  } else {
    sites.push(url);
  }

  await setBrowserStorage({ sites });

  return !enabled;
}

export function debounce(fn: () => void, delayMs = 100) {
  let id = -1;
  return () => {
    clearTimeout(id);
    id = window.setTimeout(fn, delayMs);
  };
}

export async function getCurrentTab() {
  const [tab] = await browser.tabs.query({
    active: true,
    currentWindow: true,
  });

  if (!tab.id) {
    throw "Failed to get current tab id.";
  }

  return tab as browser.tabs.Tab & { id: number };
}

export function escapeCSS(str: string): string {
  return str.replace(/([!"#$%&'()*+,.\/:;<=>?@[\\\]^`{|}~])/g, "\\$1");
}

export function getNthChild(element: Element): string {
  const siblings = Array.from(element.parentNode?.children || []);
  const index = siblings.indexOf(element) + 1;
  return `:nth-child(${index})`;
}

export function getNthOfType(element: Element): string {
  const tagName = element.tagName.toLowerCase();
  const siblings = Array.from(element.parentNode?.children || []).filter(
    (el) => el.tagName.toLowerCase() === tagName,
  );
  const index = siblings.indexOf(element) + 1;
  return `:nth-of-type(${index})`;
}

export function getElementPath(element: Element): Element[] {
  const path: Element[] = [];
  let current: Element | null = element;
  while (current && current !== document.documentElement) {
    path.unshift(current);
    current = current.parentElement;
  }
  return path;
}

export function getUniqueClasses(element: Element): string[] {
  const classes = Array.from(element.classList);
  if (!element.parentNode) return classes;

  const siblings = Array.from(element.parentNode.children).filter(
    (el) => el !== element,
  );
  return classes.filter(
    (cls) => !siblings.some((sibling) => sibling.classList.contains(cls)),
  );
}

export function getUniqueAttributes(
  element: Element,
): Array<{ name: string; value: string }> {
  const attributeNames = element
    .getAttributeNames()
    .filter((name) => !["class", "id", "style"].includes(name));

  if (!element.parentNode) {
    return attributeNames.map((name) => ({
      name,
      value: element.getAttribute(name) || "",
    }));
  }

  const siblings = Array.from(element.parentNode.children).filter(
    (el) => el !== element,
  );

  return attributeNames
    .filter((name) => {
      const value = element.getAttribute(name);
      return !siblings.some((sibling) => sibling.getAttribute(name) === value);
    })
    .map((name) => ({
      name,
      value: element.getAttribute(name) || "",
    }));
}

export function describeElement(element: Element) {
  const tagName = element.tagName.toLowerCase();
  const id = element.id;
  const classes = Array.from(element.classList);
  return { tagName, id, classes };
}

export function elementMatchesQuery(element: Element, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return false;

  try {
    if (element.matches(query)) return true;
  } catch (_) {}

  const { tagName, id, classes } = describeElement(element);
  if (tagName.includes(q)) return true;
  if (id.toLowerCase().includes(q)) return true;
  if (classes.some((cls) => cls.toLowerCase().includes(q))) return true;

  for (const attr of element.getAttributeNames()) {
    if (attr === "class" || attr === "id") continue;
    const value = element.getAttribute(attr) ?? "";
    if (attr.toLowerCase().includes(q) || value.toLowerCase().includes(q)) {
      return true;
    }
  }

  return false;
}

export async function removeSelectorFromBlacklist(
  selector: string,
  host = urlToID(location),
) {
  const { blacklists } = await fetchBrowserStorage("blacklists");
  const blacklist = getBlacklist(blacklists, host);

  const idx = blacklist.indexOf(selector);
  if (idx !== -1) {
    blacklist.splice(idx, 1);
    await setBrowserStorage({ blacklists });
  }

  return blacklists;
}

export function findMatchingBlacklistSelectors(
  element: Element,
  blacklist: string[],
) {
  return blacklist.filter((selector) => {
    try {
      return element.matches(selector);
    } catch (_) {
      return false;
    }
  });
}

export function elementMatchesBlacklist(element: Element, blacklist: string[]) {
  return findMatchingBlacklistSelectors(element, blacklist).length > 0;
}

type BrowserMsg<Name extends string, T = {}> = { event: Name } & T;

type BrowserEvent =
  | BrowserMsg<"popupClose">
  | BrowserMsg<"highlightSelector", { selector?: string }>
  | BrowserMsg<"toggleZapMode">
  | BrowserMsg<"toggleDarkMode">
  | BrowserMsg<"blacklistUpdate">
  | BrowserMsg<"toggleZapMode">
  | BrowserMsg<"getZapMode">;

export function sendBrowserMessage(tabId: number, ev: BrowserEvent) {
  return browser.tabs.sendMessage(tabId, ev);
}

export function onStorageChange(fn: (changes: StorageChanges) => void) {
  return browser.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") return fn(changes);
  });
}

export function onBrowserMessage(fn: (ev: BrowserEvent) => void) {
  return browser.runtime.onMessage.addListener(fn);
}

export function numericInput(): Attachment<HTMLInputElement> {
  return (input) => {
    const keydown = (e: KeyboardEvent) => {
      if (
        (e.key >= "0" && e.key <= "9") ||
        [
          "Backspace",
          "Delete",
          "ArrowLeft",
          "ArrowRight",
          "ArrowDown",
          "ArrowUp",
          "Tab",
        ].includes(e.key)
      ) {
        return;
      }
      e.preventDefault();
    };

    const paste = (e: ClipboardEvent) => {
      const paste = e.clipboardData?.getData("text");
      if (paste && !/^\d*$/.test(paste)) {
        e.preventDefault();
      }
    };

    const drag = (e: DragEvent) => {
      const text = e.dataTransfer?.getData("text/plain");
      if (text && !/^\d*$/.test(text)) {
        e.preventDefault();
      }
    };

    input.setAttribute("type", "number");
    input.setAttribute("inputmode", "numeric");

    input.addEventListener("keydown", keydown);
    input.addEventListener("paste", paste);
    input.addEventListener("drop", drag);

    return () => {
      input.removeEventListener("keydown", keydown);
      input.removeEventListener("paste", paste);
      input.removeEventListener("drop", drag);
    };
  };
}
