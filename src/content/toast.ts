let toastEl: HTMLDivElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function clearToast(): void {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (toastEl) {
    toastEl.remove();
    toastEl = null;
  }
}

export function showToast(message: string): void {
  if (!message) return;

  if (!toastEl || !toastEl.isConnected) {
    toastEl = document.createElement("div");
    toastEl.setAttribute("role", "status");
    toastEl.style.cssText = [
      "position:fixed",
      "top:16px",
      "right:16px",
      "z-index:2147483647",
      "max-width:min(380px, calc(100vw - 32px))",
      "padding:10px 14px",
      "border-radius:8px",
      "background:#111827",
      "color:#f9fafb",
      "font:13px/1.45 system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      "box-shadow:0 8px 24px rgba(0,0,0,0.25)",
      "pointer-events:none"
    ].join(";");
    document.documentElement.appendChild(toastEl);
  }

  toastEl.textContent = message;

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = null;
    toastEl?.remove();
    toastEl = null;
  }, 9000);
}
