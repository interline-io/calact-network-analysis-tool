export function capitalize (s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
}

// Text made safe to put in HTML.
export function escapeHtml (s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c] || c))
}

// Names as one short label: up to three in full, or else the first two and
// how many more
export function summarizeNames (names: string[]): string {
  return names.length <= 3 ? names.join('; ') : `${names.slice(0, 2).join('; ')} and ${names.length - 2} more`
}
