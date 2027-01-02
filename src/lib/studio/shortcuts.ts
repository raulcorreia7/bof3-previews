export const presets = {
  overview: { label: "Overview", keys: ["Alt+1"] },
  sprites: { label: "Sprite & Anim", keys: ["Alt+2"], filter: "sprite" },
  engine: { label: "Area & Lighting", keys: ["Alt+3"] },
  data: { label: "Data & L10n", keys: ["Alt+4"], filter: "data" },
  audio: { label: "Audio", keys: ["Alt+5"], filter: "audio" },
  pipeline: { label: "Pipeline & Export", keys: ["Alt+6"] },
} as const;

export const shortcuts = {
  palette: { label: "Command palette", keys: ["Ctrl+K"] },
  search: { label: "Search", keys: ["/"] },
  undo: { label: "Undo edit", keys: ["Ctrl+Z"] },
  redo: { label: "Redo edit", keys: ["Ctrl+Shift+Z", "Ctrl+Y"] },
  save: { label: "Save edit", keys: ["Ctrl+S"] },
  focus: { label: "Focus mode", keys: ["F"] },
  escape: { label: "Close or exit focus", keys: ["Escape"] },
  explorer: { label: "Explorer", keys: ["["] },
  inspector: { label: "Inspector", keys: ["]"] },
  compare: { label: "Compare", keys: ["1"] },
  matrix: { label: "Matrix", keys: ["2"] },
  spells: { label: "Spells", keys: ["3"] },
  studio: { label: "Studio", keys: ["4"] },
  ...presets,
  previous: { label: "Previous asset", keys: ["K", "PageUp"] },
  next: { label: "Next asset", keys: ["J", "PageDown"] },
  left: { label: "Previous or wipe left", keys: ["ArrowLeft"] },
  right: { label: "Next or wipe right", keys: ["ArrowRight"] },
  first: { label: "First in filmstrip", keys: ["Home"] },
  last: { label: "Last in filmstrip", keys: ["End"] },
  center: { label: "Center wipe", keys: ["0"] },
  blink: { label: "Blink A/B", keys: ["T"] },
  pixel: { label: "Pixel 1:1", keys: ["P"] },
  peek: { label: "Hold to peek", keys: ["Alt"] },
  play: { label: "Play or pause", keys: ["Space"] },
  back: { label: "Previous frame", keys: [","] },
  forward: { label: "Next frame", keys: ["."] },
  share: { label: "Copy timed link", keys: ["S"] },
} as const;

type Shortcut = keyof typeof shortcuts;
const bindings = new Map<string, Shortcut>();
for (const action of Object.keys(shortcuts) as Shortcut[]) {
  for (const key of shortcuts[action].keys) bindings.set(key, action);
}

type EditAction = "save" | "undo" | "redo";

export function editKeys(action: EditAction): string {
  return shortcuts[action].keys.flatMap(key =>
    [key.replace("Ctrl", "Control"), key.replace("Ctrl", "Meta")],
  ).join(" ");
}

export function runEdit(action: EditAction): boolean {
  const selector = `[aria-keyshortcuts="${editKeys(action)}"]:not(:disabled)`;
  const panel = document.activeElement?.closest('[data-slot="card"]');
  const controls = document.querySelectorAll<HTMLElement>(selector);
  const control = panel?.querySelector<HTMLElement>(selector) ??
    Array.from(controls).find(el => el.getClientRects().length);
  if (!control) return false;
  control.click();
  return true;
}

function chord(event: KeyboardEvent): string {
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  if (event.altKey && key !== "Alt") {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return "";
    return "Alt+" + (event.code.match(/^Digit(\d)$/)?.[1] ?? key);
  }
  if (event.ctrlKey || event.metaKey) return (event.shiftKey ? "Ctrl+Shift+" : "Ctrl+") + key;
  return key === " " ? "Space" : key;
}

function capturesKeys(element: Element | null): boolean {
  return element instanceof HTMLElement &&
    (element.isContentEditable || element.matches("input, textarea, select, iframe"));
}

export function studioShortcut(event: KeyboardEvent): Shortcut | undefined {
  if (event.defaultPrevented || event.isComposing) return;
  const action = bindings.get(chord(event));
  if (!action || document.activeElement instanceof HTMLIFrameElement) return;
  if (document.querySelector('[role="dialog"][data-state="open"], dialog[open]')) return;
  if (action === "palette" || action === "save" || action === "escape") return action;
  if (capturesKeys(document.activeElement) || (event.target instanceof Element && capturesKeys(event.target))) return;
  return action;
}
