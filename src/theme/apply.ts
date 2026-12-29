export type Mode = "auto" | "light" | "dark";
export type Scheme = "dark" | "light";

export interface Tokens {
  bg: string;
  card: string;
  line: string;
  ink: string;
  mute: string;
  accent: string;
  track: string;
}

const DARK: Tokens = {
  bg: "#0d1117",
  card: "#161b22",
  line: "#30363d",
  ink: "#c9d1d9",
  mute: "#8b949e",
  accent: "#58a6ff",
  track: "#21262d",
};

const LIGHT: Tokens = {
  bg: "#ffffff",
  card: "#f6f8fa",
  line: "#d0d7de",
  ink: "#1f2328",
  mute: "#59636e",
  accent: "#0969da",
  track: "#e6eaef",
};

const STORAGE_KEY = "bof3-previews-theme";
const dark = () => window.matchMedia("(prefers-color-scheme: dark)");

export function storedMode(): Mode {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "auto";
  } catch {
    return "auto";
  }
}

export function saveMode(mode: Mode): void {
  try {
    if (mode === "auto") window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* private window or blocked storage */
  }
}

const schemeOf = (mode: Mode): Scheme => (mode === "auto" ? (dark().matches ? "dark" : "light") : mode);

export function applyMode(mode: Mode): Tokens {
  const scheme = schemeOf(mode);
  const tokens = scheme === "dark" ? DARK : LIGHT;
  const root = document.documentElement;
  for (const [key, value] of Object.entries(tokens)) {
    root.style.setProperty(`--${key}`, value);
  }
  root.dataset.theme = scheme;
  root.style.colorScheme = scheme;
  return tokens;
}

export function watchSystemScheme(listener: () => void): () => void {
  const query = dark();
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
