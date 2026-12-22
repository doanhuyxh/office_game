import type { SocialAccountStatus, SocialPlatform, SocialTokenStatus } from './asset.types';

export interface IFacebookAccount {
  id: string; platform: SocialPlatform; name: string; externalId: string | null; loginHint: string | null; ownerDepartmentId: string | null;
  ownerDepartmentName: string | null; status: SocialAccountStatus; holderEmployeeId: string | null; holderName: string | null; holderCode: string | null;
  note: string | null; hasToken: boolean; tokenStatus: SocialTokenStatus; tokenError: string | null; tokenCheckedAt: string | null;
  tokenOwnerName: string | null; pagesSyncedAt: string | null; pageCount: number; createdAt: string;
  tokenPermissions: IFacebookTokenPermission[] | null;
  tokenPermissionsError: string | null;
  missingPermissions: IFacebookMissingPermission[];
}
export interface IFacebookTokenPermission { permission: string; status: string; required: boolean }
export interface IFacebookMissingPermission { permission: string; impact: string }
export interface IFacebookPage {
  id: string; accountId: string; accountName: string; externalId: string; name: string; category: string | null; link: string | null;
  pictureUrl: string | null; isActive: boolean; canPost: boolean; syncedAt: string;
}
export interface IFacebookAssignment {
  id: string; employeeId: string; employeeName: string; employeeCode: string; assignedAt: string; assignedByName: string | null;
  assignNote: string | null; returnedAt: string | null; returnedByName: string | null; returnNote: string | null;
}
export interface IFacebookAccountDetail { account: IFacebookAccount; pages: IFacebookPage[]; history: IFacebookAssignment[] }
export interface IFacebookAccountRequest {
  name: string; externalId: string | null; loginHint: string | null; ownerDepartmentId: string | null; note: string | null; token?: string | null;
}
