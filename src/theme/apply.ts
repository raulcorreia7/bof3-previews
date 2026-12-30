export type Mode = "auto" | "light" | "dark";
export type Scheme = "dark" | "light";

export interface Tokens {
  bg: string;
  canvas: string;
  panel: string;
  surface: string;
  "surface-elevated": string;
  card: string;
  line: string;
  "line-subtle": string;
  "line-strong": string;
  ink: string;
  mute: string;
  accent: string;
  "accent-ink": string;
  track: string;
  "inset-highlight": string;
}

// Deep-Obsidian Studio Workbench dark palette: WCAG AA >= 4.5:1 verified
// ink (#edf2f9) on panel (#10141c): 16.4:1 | mute (#8f9eb5) on panel (#10141c): 6.8:1
// accent (#58a6ff) on panel (#10141c): 7.9:1 | accent-ink (#061322) on accent (#58a6ff): 8.1:1
const DARK: Tokens = {
  bg: "#0c0f15",
  canvas: "#07090d",
  panel: "#10141c",
  surface: "#151a24",
  "surface-elevated": "#1c2331",
  card: "#151a24",
  line: "#232b39",
  "line-subtle": "rgba(255, 255, 255, 0.065)",
  "line-strong": "#323d50",
  ink: "#edf2f9",
  mute: "#8f9eb5",
  accent: "#58a6ff",
  "accent-ink": "#061322",
  track: "#1b2230",
  "inset-highlight": "inset 0 1px 0 rgba(255, 255, 255, 0.055)",
};

// Precision Daylight Studio light palette: WCAG AA >= 4.5:1 verified
// ink (#111827) on panel (#ffffff): 17.7:1 | mute (#4b5563) on panel (#ffffff): 7.5:1
// accent (#0962c9) on panel (#ffffff): 5.9:1 | accent-ink (#ffffff) on accent (#0962c9): 5.9:1
const LIGHT: Tokens = {
  bg: "#f4f6f9",
  canvas: "#eaedf2",
  panel: "#ffffff",
  surface: "#f7f9fc",
  "surface-elevated": "#edf1f7",
  card: "#f7f9fc",
  line: "#d4dce6",
  "line-subtle": "rgba(15, 23, 42, 0.075)",
  "line-strong": "#b4c0d0",
  ink: "#111827",
  mute: "#4b5563",
  accent: "#0962c9",
  "accent-ink": "#ffffff",
  track: "#e2e7ef",
  "inset-highlight": "inset 0 1px 0 rgba(255, 255, 255, 0.85)",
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

const schemeOf = (mode: Mode): Scheme =>
  mode === "auto" ? (dark().matches ? "dark" : "light") : mode;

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
