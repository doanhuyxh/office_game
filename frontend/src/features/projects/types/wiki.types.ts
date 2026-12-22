
export interface IWikiTreeItem {
  id: string; parentId: string | null; title: string; summary: string | null; position: number; version: number; locked: boolean;
  updatedAt: string; updatedByName: string; updatedByBot: boolean; contentLength: number;
}
export interface IWikiTree { pages: IWikiTreeItem[]; canEdit: boolean; canManage: boolean; maxPages: number; maxDepth: number; maxContent: number; prefs: IWikiPrefs }
export type WikiTocSide = 'left' | 'right';
export interface IWikiPrefs { tocSide: WikiTocSide; tocCollapsed: boolean }
export interface IWikiCrumb { id: string; title: string }
export interface IWikiPage {
  id: string; projectId: string; parentId: string | null; title: string; summary: string | null; content: string; version: number; position: number;
  locked: boolean; lockedByName: string | null; lockedAt: string | null; createdAt: string; createdByName: string; createdByBot: boolean;
  updatedAt: string; updatedByName: string; updatedByBot: boolean; canEdit: boolean; canManage: boolean; path: IWikiCrumb[];
}
export interface IWikiSearchHit { id: string; parentId: string | null; title: string; summary: string | null; snippet: string; version: number; updatedAt: string }
export interface IWikiVersionItem { version: number; title: string; summary: string | null; editedAt: string; editedByName: string; editedByBot: boolean; note: string | null; contentLength: number }
export interface IWikiVersionList { items: IWikiVersionItem[]; total: number; page: number; pageSize: number }
export interface IWikiVersion { pageId: string; version: number; title: string; summary: string | null; content: string; editedAt: string; editedByName: string; editedByBot: boolean; note: string | null }

export interface IWikiCreate { title: string; summary?: string | null; content?: string | null; parentId?: string | null; note?: string | null }
export interface IWikiUpdate { baseVersion: number; title?: string | null; summary?: string | null; content?: string | null; note?: string | null }
export interface IWikiConflict { version: number; updatedByName: string; updatedAt: string; updatedByBot: boolean }
