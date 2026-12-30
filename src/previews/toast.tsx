import { AlertCircle, Check } from "lucide-solid";
import { createSignal, Show } from "solid-js";

interface ToastMessage {
  id: number;
  text: string;
  kind: "ok" | "err";
}

const [toast, setToast] = createSignal<ToastMessage | null>(null);
let nextId = 1;
let hideTimer: number | undefined;

export function showToast(text: string, kind: "ok" | "err" = "ok"): void {
  const id = nextId++;
  setToast({ id, text, kind });
  if (hideTimer !== undefined) window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    setToast((current) => (current?.id === id ? null : current));
  }, 2400);
}

export async function copyToClipboard(text: string, toastLabel = "Link copied"): Promise<boolean> {
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }

  if (!ok) {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      ok = document.execCommand("copy");
      textarea.remove();
    } catch {
      ok = false;
    }
  }

  if (ok) {
    showToast(toastLabel, "ok");
  } else {
    showToast("Could not copy to clipboard", "err");
  }
  return ok;
}

export function ToastHost() {
  return (
    <Show when={toast()}>
      {(item) => (
        <div
          role="status"
          aria-live="polite"
          class="pointer-events-none fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg border border-line-strong bg-surface-elevated/95 px-3 py-2 text-xs font-medium text-ink shadow-[var(--inset-highlight),0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-md"
        >
          <Show
            when={item().kind === "ok"}
            fallback={<AlertCircle class="size-3.5 shrink-0 text-amber-400" />}
          >
            <Check class="size-3.5 shrink-0 text-emerald-400" />
          </Show>
          <span>{item().text}</span>
        </div>
      )}
    </Show>
  );
}
