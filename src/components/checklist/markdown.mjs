// Content comes from Keepsite, not the client, but a stray "<" in a step
// must not break the page, so raw HTML renders as text and only https and
// mailto links survive.
import { Marked } from 'marked';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const SAFE = /^(?:https:\/\/|mailto:)/i;

const md = new Marked({
  gfm: true,
  renderer: {
    html({ text }) { return escapeHtml(text); },
    link({ href, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (!SAFE.test(href)) return inner;
      const external = href.toLowerCase().startsWith('https://');
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(href)}"${attrs}>${inner}</a>`;
    },
    // An image would load from a host the CSP refuses; its alt text is enough.
    image({ text }) { return escapeHtml(text); },
  },
});

export const block = (src) => (src ? md.parse(String(src), { async: false }) : '');
export const inline = (src) => (src ? md.parseInline(String(src), { async: false }) : '');

// Rendered text with the tags dropped, for an attribute that names a step.
const DECODE = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
export const plain = (src) =>
  inline(src).replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => DECODE[e]).trim();
