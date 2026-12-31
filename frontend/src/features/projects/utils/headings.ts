export interface IMarkdownHeading { line: number; text: string }

export function markdownHeadings(text: string | null | undefined, depth = 2): IMarkdownHeading[] {
  if (!text) return [];
  const out: IMarkdownHeading[] = [];
  const head = new RegExp(`^ {0,3}#{${depth}}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$`);
  let fence: string | null = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      return;
    }
    if (f) {
      fence = f[1];
      return;
    }
    const m = head.exec(raw);
    if (!m) return;
    const t = m[1]
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|~~|`)/g, '')
      .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, '$1$2')
      .trim();
    if (t) out.push({ line: i + 1, text: t });
  });
  return out;
}
