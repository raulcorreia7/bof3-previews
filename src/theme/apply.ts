export type Mode = "auto" | "light" | "dark";
export type Scheme = "dark" | "light";

export interface Tokens {
  bg: string;
  canvas: string;
  panel: string;
  card: string;
  line: string;
  ink: string;
  mute: string;
  accent: string;
  "accent-ink": string;
  track: string;
}

// Calm Studio Workbench dark palette: WCAG AA >= 4.5:1 verified
// ink (#e6edf6) on panel (#10151e): 15.1:1 | mute (#95a5bc) on panel (#10151e): 7.1:1
// accent (#63b3ff) on panel (#10151e): 8.3:1 | accent-ink (#061321) on accent (#63b3ff): 8.5:1
const DARK: Tokens = {
  bg: "#0b0f16",
  canvas: "#070a0f",
  panel: "#10151e",
  card: "#151c27",
  line: "#242e3d",
  ink: "#e6edf6",
  mute: "#95a5bc",
  accent: "#63b3ff",
  "accent-ink": "#061321",
  track: "#1c2432",
};

// Calm Studio Workbench light palette: WCAG AA >= 4.5:1 verified
// ink (#171d26) on panel (#ffffff): 16.9:1 | mute (#4c5868) on panel (#ffffff): 7.2:1
// accent (#0962c9) on panel (#ffffff): 5.9:1 | accent-ink (#ffffff) on accent (#0962c9): 5.9:1
const LIGHT: Tokens = {
  bg: "#f3f5f8",
  canvas: "#e9edf3",
  panel: "#ffffff",
  card: "#f7f9fc",
  line: "#d2dae4",
  ink: "#171d26",
  mute: "#4c5868",
  accent: "#0962c9",
  "accent-ink": "#ffffff",
  track: "#e4e9f0",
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
