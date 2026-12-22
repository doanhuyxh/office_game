import { flattenWikiTree, type IWikiNode } from './wiki-tree';

export type ShareCheck = boolean | 'indeterminate';

export const subtreeOf = (node: IWikiNode): string[] => flattenWikiTree([node]).map((n) => n.page.id);

export function checkState(node: IWikiNode, selected: ReadonlySet<string>): ShareCheck {
  const ids = subtreeOf(node);
  const n = ids.filter((id) => selected.has(id)).length;
  return n === 0 ? false : n === ids.length ? true : 'indeterminate';
}

export function toggleNode(node: IWikiNode, selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const ids = subtreeOf(node);
  if (checkState(node, selected) === true) ids.forEach((id) => next.delete(id));
  else ids.forEach((id) => next.add(id));
  return next;
}

export function selectionPayload(tree: IWikiNode[], selected: ReadonlySet<string>): { pageId: string; includeChildren: boolean }[] {
  const out: { pageId: string; includeChildren: boolean }[] = [];
  const walk = (nodes: IWikiNode[]) => {
    for (const n of nodes) {
      if (!selected.has(n.page.id)) { walk(n.children); continue; }
      const full = n.children.length > 0 && checkState(n, selected) === true;
      out.push({ pageId: n.page.id, includeChildren: full });
      if (!full) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

export function filterTree(tree: IWikiNode[], term: string): IWikiNode[] {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const q = norm(term.trim());
  if (!q) return tree;
  const walk = (nodes: IWikiNode[]): IWikiNode[] =>
    nodes.flatMap((n) => {
      const kids = walk(n.children);
      return norm(n.page.title).includes(q) || kids.length ? [{ ...n, children: kids }] : [];
    });
  return walk(tree);
}
