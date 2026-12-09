// A low-priority foundation, not a stylesheet that repaints authored documents.
// Layering is essential: even zero-specificity unlayered CSS beats Tailwind layers.
export const GENERATED_HTML_BASE_CSS = `@layer concierge-base {
  :where(html) { color-scheme: light; }
  :where(html[data-theme="dark"]) { color-scheme: dark; }
  :where(body) {
    margin: 0;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 16px;
    line-height: 1.55;
    color: #111827;
    background: #ffffff;
  }
  :where(html[data-theme="dark"] body) { color: #f3f4f6; background: #1f2937; }
  :where(img) { max-width: 100%; height: auto; }
  @media (prefers-color-scheme: dark) {
    :where(html:not([data-theme])) { color-scheme: dark; }
    :where(html:not([data-theme]) body) { color: #f3f4f6; background: #1f2937; }
  }
}`;
