const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com";
const FONT_STYLESHEET = 'https://fonts.googleapis.com/';
const BLOCKED = 'meta[http-equiv], meta[name="referrer" i], base, iframe, frame, object, embed';
const MAX_PASSES = 4;

const isLocalRef = (value: string) => value.startsWith('#') || value.startsWith('data:');

function isAllowedElement(el: Element) {
  if (el.matches(BLOCKED)) return false;
  if (el.localName === 'link') return el.getAttribute('rel')?.toLowerCase() === 'stylesheet' && !!el.getAttribute('href')?.startsWith(FONT_STYLESHEET);
  return !el.getAttribute('attributeName')?.toLowerCase().endsWith('href');
}

function strip(root: ParentNode): number {
  let removed = 0;
  for (const el of root.querySelectorAll('*')) {
    if (!isAllowedElement(el)) {
      el.remove();
      removed++;
      continue;
    }
    const anchor = el.localName === 'a' || el.localName === 'area';
    for (const name of ['href', 'xlink:href', 'referrerpolicy']) {
      const value = el.getAttribute(name);
      if (value === null || (name !== 'referrerpolicy' && !anchor && (el.localName === 'link' || isLocalRef(value.trim())))) continue;
      el.removeAttribute(name);
      removed++;
    }
    if (el instanceof HTMLTemplateElement) removed += strip(el.content);
  }
  return removed;
}

function withPolicy(doc: Document) {
  const meta = (attrs: Record<string, string>) => {
    const el = doc.createElement('meta');
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    return el;
  };
  doc.head.prepend(meta({ charset: 'utf-8' }), meta({ 'http-equiv': 'Content-Security-Policy', content: CSP }), meta({ name: 'referrer', content: 'no-referrer' }));
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

export function toSafeDocument(html: string) {
  let source = html;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    const removed = strip(doc);
    if (pass > 0 && removed === 0) return withPolicy(doc);
    source = `<!doctype html>${doc.documentElement.outerHTML}`;
  }
  return withPolicy(new DOMParser().parseFromString('', 'text/html'));
}
