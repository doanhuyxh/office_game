import type { IWikiTreeItem } from '../types/wiki.types';

export interface IWikiNode { page: IWikiTreeItem; depth: number; children: IWikiNode[] }

export function buildWikiTree(pages: IWikiTreeItem[]): IWikiNode[] {
  const ids = new Set(pages.map((p) => p.id));
  const byParent = new Map<string | null, IWikiTreeItem[]>();
  for (const p of pages) {
    const key = p.parentId && ids.has(p.parentId) ? p.parentId : null;
    byParent.set(key, [...(byParent.get(key) ?? []), p]);
  }
  const build = (parent: string | null, depth: number): IWikiNode[] =>
    (byParent.get(parent) ?? [])
      .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, 'vi'))
      .map((page) => ({ page, depth, children: build(page.id, depth + 1) }));
  return build(null, 1);
}

export function flattenWikiTree(nodes: IWikiNode[]): IWikiNode[] {
  return nodes.flatMap((n) => [n, ...flattenWikiTree(n.children)]);
}

export function subtreeHeight(node: IWikiNode): number {
  return 1 + Math.max(0, ...node.children.map(subtreeHeight));
}

export function subtreeIds(node: IWikiNode): Set<string> {
  return new Set(flattenWikiTree([node]).map((n) => n.page.id));
}
