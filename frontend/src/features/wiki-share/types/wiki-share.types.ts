
export interface IPublicWikiShareNode { id: string; parentId: string | null; title: string }
export interface IPublicWikiShare {
  projectName: string; rootPageId: string | null; pages: IPublicWikiShareNode[]; expiresAt: string; recipientName: string | null;
  requiresPassword: boolean; locked: boolean; notSharedHref: string;
}
export interface IPublicWikiCrumb { id: string; title: string }
export interface IPublicWikiPage { id: string; parentId: string | null; title: string; summary: string | null; content: string; updatedAt: string; path: IPublicWikiCrumb[] }
