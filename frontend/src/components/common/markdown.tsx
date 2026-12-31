import { type ReactNode, useMemo } from 'react';
import type { Parent, Root, RootContent, Text } from 'mdast';
import ReactMarkdown, { type Components, defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { PluggableList } from 'unified';
import { HtmlPreview } from '@/components/common/html-preview';
import { cn } from '@/utils/cn';
import { splitMentions } from '@/utils/mention';
import { isTrustedMediaUrl } from '@/utils/trustedMedia';

const isTaskList = (className?: string) => !!className?.includes('contains-task-list');
const TASK_LIST = 'ml-0 list-none [&>li:not(.task-list-item)]:ml-6';

const COMPONENTS: Components = {
  h1: ({ node: _n, className, ...p }) => <h1 className={cn('mt-3 mb-1 text-lg font-semibold first:mt-0', className)} {...p} />,
  h2: ({ node: _n, className, ...p }) => <h2 className={cn('mt-3 mb-1 text-base font-semibold first:mt-0', className)} {...p} />,
  h3: ({ node: _n, className, ...p }) => <h3 className={cn('mt-2 mb-1 text-sm font-semibold first:mt-0', className)} {...p} />,
  h4: ({ node: _n, ...p }) => <h4 className="mt-2 mb-1 text-sm font-medium first:mt-0" {...p} />,
  p: ({ node: _n, ...p }) => <p className="my-1.5 first:mt-0 last:mb-0" {...p} />,
  ul: ({ node: _n, className, ...p }) => <ul className={cn('my-1.5 ml-5 list-disc space-y-0.5 [&_ul]:my-0.5', isTaskList(className) && cn(TASK_LIST, '[&>li:not(.task-list-item)]:list-disc'), className)} {...p} />,
  ol: ({ node: _n, className, ...p }) => <ol className={cn('my-1.5 ml-5 list-decimal space-y-0.5 [&_ol]:my-0.5', isTaskList(className) && cn(TASK_LIST, '[&>li:not(.task-list-item)]:list-decimal'), className)} {...p} />,
  li: ({ node: _n, className, ...p }) => <li className={cn(className?.includes('task-list-item') && 'relative list-none pl-6', className)} {...p} />,
  a: ({ node: _n, ...p }) => <a className="wrap-break-word text-primary underline underline-offset-2" target="_blank" rel="noopener noreferrer" {...p} />,
  blockquote: ({ node: _n, ...p }) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground" {...p} />,
  hr: () => <hr className="my-3" />,
  img: ({ node: _n, alt, src, ...p }) => isTrustedMediaUrl(src)
    ? <img alt={alt ?? ''} src={src} loading="lazy" className="my-2 max-h-96 max-w-full rounded-md border" {...p} />
    : <a href={src} target="_blank" rel="noopener noreferrer" className="wrap-break-word text-primary underline underline-offset-2">[ảnh{alt ? `: ${alt}` : ''}]</a>,
  pre: ({ node: _n, ...p }) => <pre className="my-2 overflow-x-auto rounded-md bg-muted p-3 text-xs [&_code]:bg-transparent [&_code]:p-0" {...p} />,
  code: ({ node: _n, ...p }) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]" {...p} />,
  table: ({ node: _n, ...p }) => <div className="my-2 overflow-x-auto"><table className="w-full border-collapse text-xs wrap-normal" {...p} /></div>,
  th: ({ node: _n, ...p }) => <th className="border bg-muted px-2 py-1 text-left font-medium" {...p} />,
  td: ({ node: _n, ...p }) => <td className="border px-2 py-1 align-top" {...p} />,
  input: ({ node: _n, className: _c, ...p }) => <input {...p} disabled className="absolute top-[0.3125em] left-0.5 m-0 size-3.5 accent-primary" />,
};

type PreProps = Parameters<Extract<Components['pre'], (p: never) => unknown>>[0];

function HtmlBlock(props: PreProps) {
  const code = props.node?.children[0];
  if (code?.type === 'element' && code.tagName === 'code' && String(code.properties.className).toLowerCase() === 'language-html') {
    const html = code.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
    if (html.trim()) return <HtmlPreview html={html} />;
  }
  const Pre = COMPONENTS.pre as (p: PreProps) => ReactNode;
  return Pre(props);
}

export const markdownHeadingId = (prefix: string, line: number) => `${prefix}-L${line}`;

function withHeadingIds(base: Components, prefix: string): Components {
  const tags = ['h1', 'h2', 'h3'] as const;
  const out: Components = { ...base };
  for (const tag of tags) {
    const Base = base[tag] as (p: Record<string, unknown>) => ReactNode;
    out[tag] = ({ node, className, ...p }) => {
      const line = node?.position?.start.line;
      return Base({ ...p, node, className: cn('scroll-mt-20', className), id: line ? markdownHeadingId(prefix, line) : undefined });
    };
  }
  return out;
}

const NO_IMAGES: Components = { ...COMPONENTS, img: ({ alt }) => <span className="text-muted-foreground">[ảnh{alt ? `: ${alt}` : ''}]</span> };

const MENTION_CLASS = ['rounded', 'bg-primary/10', 'px-1', 'font-medium', 'text-primary'];

function remarkMentions(names: ReadonlyMap<string, string>) {
  const walk = (node: Parent) => {
    const out: RootContent[] = [];
    for (const child of node.children as RootContent[]) {
      if (child.type === 'text') {
        for (const part of splitMentions(child.value, names))
          out.push(typeof part === 'string' ? { type: 'text', value: part }
            : { type: 'text', value: `@${part.name}`, data: { hName: 'span', hProperties: { className: MENTION_CLASS, title: part.code, dataMention: part.code } } } satisfies Text);
      } else {
        if ('children' in child && child.type !== 'link' && child.type !== 'linkReference') walk(child);
        out.push(child);
      }
    }
    node.children = out as Parent['children'];
  };
  return (tree: Root) => walk(tree);
}

export function Markdown({ text, className, noImages, mentions, headingIds, renderLink, keepUrl, htmlPreview }: {
  text: string; className?: string; noImages?: boolean; mentions?: ReadonlyMap<string, string>; headingIds?: string;
  renderLink?: (href: string | undefined, children: ReactNode) => ReactNode | undefined; keepUrl?: (url: string) => boolean; htmlPreview?: boolean;
}) {
  const components = useMemo(() => {
    const images = noImages ? NO_IMAGES : COMPONENTS;
    const base = htmlPreview ? { ...images, pre: HtmlBlock } : images;
    const withIds = headingIds ? withHeadingIds(base, headingIds) : base;
    if (!renderLink) return withIds;
    const Default = withIds.a as (p: object) => ReactNode;
    return { ...withIds, a: (p) => renderLink(p.href, p.children) ?? Default(p) } satisfies Components;
  }, [noImages, headingIds, renderLink, htmlPreview]);
  const urlTransform = useMemo(() => (keepUrl ? (url: string) => (keepUrl(url) ? url : defaultUrlTransform(url)) : defaultUrlTransform), [keepUrl]);
  const plugins = useMemo<PluggableList>(() => (mentions && mentions.size > 0 ? [remarkGfm, [remarkMentions, mentions]] : [remarkGfm]), [mentions]);
  return (
    <div className={cn('min-w-0 text-sm leading-relaxed wrap-anywhere', className)}>
      <ReactMarkdown remarkPlugins={plugins} components={components} urlTransform={urlTransform}>{text}</ReactMarkdown>
    </div>
  );
}
