
export type WikiShareStatus = 'active' | 'expired' | 'revoked' | 'gone';
export type WikiShareScope = 'all' | 'pages';
export interface IWikiSharePage { id: string; title: string; includeChildren: boolean; deleted: boolean }

export interface IWikiShare {
  id: string; scope: WikiShareScope; pageCount: number; pages: IWikiSharePage[]; label: string | null; recipientName: string | null; hasPassword: boolean;
  expiresAt: string; revokedAt: string | null; revokedByName: string | null; createdAt: string; createdByName: string; viewCount: number;
  lastViewedAt: string | null; status: WikiShareStatus;
}
export interface IWikiShareCreated { id: string; token: string; expiresAt: string; share: IWikiShare }
export interface IWikiShareCreate {
  scope: WikiShareScope; pages: { pageId: string; includeChildren: boolean }[]; days?: number | null; expiresOn?: string | null; label?: string | null; recipientName?: string | null; password?: string | null;
}
export interface IWikiShareView { at: string; ip: string | null; userAgent: string | null }
export interface IWikiShareViewList { items: IWikiShareView[]; total: number; page: number; pageSize: number }
