/** Khớp DTO module Sales (back-end). Tiền: VND số nguyên. Ngày: yyyy-MM-dd (giờ VN). */
export type CustomerKind = 'Company' | 'Individual';
export type ActivityKind = 'Call' | 'Meeting' | 'Email' | 'Message' | 'Note';
export type OpportunityStage = 'Lead' | 'Contacted' | 'Quoted' | 'Negotiating' | 'Won' | 'Lost';
export type BillingKind = 'Milestone' | 'Monthly' | 'OneTime';
export type ContractStatus = 'Active' | 'Completed' | 'Cancelled';
export type InstallmentState = 'Upcoming' | 'DueSoon' | 'Overdue' | 'Partial' | 'Paid' | 'Cancelled';

/** Kênh khách đến (TEST-321) — khớp enum `AcquisitionChannel` ở BE. */
export type AcquisitionChannel = 'Organic' | 'PaidAds' | 'Social' | 'Referral' | 'Event' | 'Outbound' | 'Other';
/** Nguồn khách lần đầu — bản ghi JSON (`CustomerAttribution` ở BE); trường trống không có trong JSON. */
export interface ICustomerAttribution {
  v: number; channel: AcquisitionChannel; platform?: string; source?: string; medium?: string; campaign?: string; campaignId?: string; adGroup?: string; ad?: string;
  term?: string; content?: string; landingUrl?: string; referrerUrl?: string; referredBy?: string;
  clickIds?: { gclid?: string; fbclid?: string; ttclid?: string }; capturedAt: string; capturedBy: string; extra?: Record<string, string>;
}
/** Dữ liệu nguồn khách gửi lên (BE chuẩn hoá + tách UTM từ `landingUrl`). */
export interface IAttributionInput {
  channel?: AcquisitionChannel | null; platform?: string | null; source?: string | null; medium?: string | null; campaign?: string | null; campaignId?: string | null;
  adGroup?: string | null; ad?: string | null; term?: string | null; content?: string | null; landingUrl?: string | null; referrerUrl?: string | null;
  referredBy?: string | null; gclid?: string | null; fbclid?: string | null; ttclid?: string | null; extra?: Record<string, string> | null;
}
export interface ICustomerFilters { channel?: AcquisitionChannel; platform?: string; campaign?: string }
export interface ICustomer {
  id: string; code: string; name: string; kind: CustomerKind; taxCode: string | null; phone: string | null; email: string | null; source: string | null;
  ownerEmployeeId: string; ownerName: string; isActive: boolean; createdAt: string; openOpportunities: number; activeContracts: number;
  attribution: ICustomerAttribution | null;
  /** Đã "vẫn tạo khách mới" dù trùng SĐT / email (TEST-322). */
  possibleDuplicate: boolean;
}
/** Lượt khách đến (nguồn lần đầu + mỗi lần quay lại); lượt cùng kênh / nguồn / chiến dịch trong 24 giờ gộp (count). */
export interface ICustomerTouch {
  id: string; at: string; lastAt: string; count: number; attribution: ICustomerAttribution | null; createdByName: string; note: string | null;
}
export interface ITouchRequest { attribution: IAttributionInput; note?: string | null }
export interface ITouchResult { id: string; merged: boolean }
/** Khách trùng mà người tạo được xem (409 duplicate_customer). */
export interface IDuplicateCustomer { id: string; code: string; name: string }
export interface IContact { id: string; name: string; title: string | null; phone: string | null; email: string | null; isPrimary: boolean }
export interface IActivity {
  id: string; customerId: string; customerName: string | null; opportunityId: string | null; kind: ActivityKind; at: string; content: string;
  nextAction: string | null; nextActionOn: string | null; createdByName: string;
}
export interface IOpportunity {
  id: string; customerId: string; customerName: string; title: string; businessLineId: string | null; stage: OpportunityStage; value: number; probability: number;
  weighted: number; expectedCloseOn: string | null; lostReason: string | null; ownerEmployeeId: string; ownerName: string; createdAt: string; closedAt: string | null;
}
export interface IContract {
  id: string; code: string; customerId: string; customerName: string; title: string; businessLineId: string | null; totalValue: number; billing: BillingKind;
  status: ContractStatus; signedOn: string; endOn: string | null; ownerEmployeeId: string; ownerName: string; scheduled: number; collected: number; outstanding: number; overdue: number;
}
export interface ICustomerDetail {
  customer: ICustomer; address: string | null; note: string | null; contacts: IContact[]; activities: IActivity[]; opportunities: IOpportunity[]; contracts: IContract[]; canEdit: boolean;
  touches: ICustomerTouch[]; duplicateReason: string | null;
  /** Khách đã gộp vào khách này (TEST-324) — chỉ đọc. */
  mergedInto: IDuplicateCustomer | null;
  /** Được gộp khách này vào khách khác (Quản trị tài chính, khách chưa gộp). */
  canMerge: boolean;
}
export interface IMergeRequest { targetId: string; reason?: string | null }
export interface IMergeResult {
  targetId: string; targetCode: string; moved: { contacts: number; activities: number; touches: number; opportunities: number; quotes: number; contracts: number };
}
export interface ICollection { id: string; date: string; amount: number; active: boolean; createdByName: string; createdAt: string }
export interface IInstallment {
  id: string; order: number; title: string; dueOn: string; amount: number; collected: number; remaining: number; state: InstallmentState; agingBucket: string | null;
  cancelReason: string | null; collections: ICollection[]; appendixId: string | null;
}
/** Yêu cầu thay đổi (CR) của dự án — không có tiền. */
export interface IChangeRequestRef { id: string; projectId: string; code: string; title: string; status: string; billable: boolean; estimateManDays: number | null }
export interface IAppendix {
  id: string; code: string; title: string; signedOn: string; valueBeforeTaxDelta: number; totalDelta: number; changeRequestId: string | null; changeRequestCode: string | null;
  note: string | null; cancelled: boolean; cancelReason: string | null; createdByName: string; createdAt: string;
}
export interface IAppendixRequest {
  code: string; title: string; signedOn: string; valueBeforeTaxDelta: number; installments: IInstallmentInput[]; changeRequestId?: string | null; note?: string | null;
}
/** valueBeforeTax / contract.totalValue = hiện tại (đã gồm phụ lục); original* = gốc. */
export interface IContractDetail {
  contract: IContract; valueBeforeTax: number; vatRate: number; note: string | null; opportunityId: string | null; installments: IInstallment[]; canEdit: boolean; canCollect: boolean;
  originalValueBeforeTax: number; originalTotalValue: number; appendices: IAppendix[]; pendingChangeRequests: IChangeRequestRef[];
}
export interface IReceivableItem {
  installmentId: string; contractId: string; contractCode: string; customerId: string; customerName: string; ownerName: string; title: string; dueOn: string;
  amount: number; collected: number; remaining: number; state: InstallmentState; agingBucket: string | null;
}
export interface IReceivables { outstanding: number; overdue: number; dueSoon: number; buckets: Record<string, number>; items: IReceivableItem[] }

export interface ICustomerRequest {
  name: string; kind: CustomerKind; taxCode?: string | null; address?: string | null; phone?: string | null; email?: string | null; source?: string | null; note?: string | null;
  ownerEmployeeId?: string | null; isActive?: boolean;
  /** Không gửi (undefined) khi sửa = giữ nguyên nguồn cũ. */
  attribution?: IAttributionInput;
  /** Chỉ khi tạo: vẫn tạo dù trùng SĐT / email — bắt buộc lý do. */
  forceCreate?: boolean; forceReason?: string | null;
}
export interface IContactRequest { name: string; title?: string | null; phone?: string | null; email?: string | null; isPrimary?: boolean }
export interface IActivityRequest { kind: ActivityKind; content: string; opportunityId?: string | null; nextAction?: string | null; nextActionOn?: string | null }
export interface IOpportunityRequest {
  customerId: string; title: string; stage: OpportunityStage; value: number; probability?: number | null; businessLineId?: string | null; expectedCloseOn?: string | null;
  lostReason?: string | null; ownerEmployeeId?: string | null;
}
export interface IInstallmentInput { title: string; dueOn: string; amount: number }
export interface IContractRequest {
  code: string; customerId: string; title: string; valueBeforeTax: number; vatRate: number; signedOn: string; billing: BillingKind; installments: IInstallmentInput[];
  endOn?: string | null; opportunityId?: string | null; businessLineId?: string | null; note?: string | null; quoteId?: string | null;
}
export interface IContractUpdate { title: string; status: ContractStatus; endOn?: string | null; note?: string | null }
export interface ICollectRequest { amount: number; date: string; accountId: string; categoryId?: string | null; invoiceNumber?: string | null }

export type QuoteStatus = 'Draft' | 'PendingApproval' | 'Ready' | 'Sent' | 'Accepted' | 'Rejected' | 'Superseded' | 'Cancelled';
/** `group`: nhóm hạng mục (BE xếp các dòng cùng nhóm liền nhau, Excel thành mục A, B…); `detail`: mô tả chi tiết. */
export interface IQuoteLineInput { description: string; unit: string | null; quantity: number; unitPrice: number; group: string | null; detail: string | null }
export interface IQuoteLine extends IQuoteLineInput { id: string; order: number; amount: number }
/** Link tài liệu báo giá (Google Docs / Sheets…); `kind` do BE nhận theo tên miền. */
export type QuoteLinkKind = 'doc' | 'sheet' | 'slide' | 'other';
export interface IQuoteLinkInput { url: string; title: string | null }
export interface IQuoteLink extends IQuoteLinkInput { kind: QuoteLinkKind }
export interface IQuote {
  id: string; code: string; number: number; version: number; customerId: string; customerName: string; opportunityId: string | null; title: string; issuedOn: string;
  validUntil: string; vatRate: number; discountPercent: number; subtotal: number; discount: number; beforeTax: number; vat: number; total: number; status: QuoteStatus;
  expired: boolean; ownerEmployeeId: string; ownerName: string; contractId: string | null; createdAt: string; links: IQuoteLink[];
}
export interface IQuoteDetail {
  quote: IQuote; lines: IQuoteLine[]; terms: string | null; note: string | null; businessLineId: string | null; approvalRequestId: string | null; approvalComment: string | null;
  sentAt: string | null; decidedOn: string | null; decisionNote: string | null; canEdit: boolean; needsApproval: boolean; discountLimitPercent: number;
  versions: { id: string; version: number; status: QuoteStatus; total: number; createdAt: string }[];
}
export interface IQuoteRequest {
  customerId: string; title: string; validUntil: string; vatRate: number; lines: IQuoteLineInput[]; discountPercent: number; issuedOn?: string | null;
  opportunityId?: string | null; businessLineId?: string | null; terms?: string | null; note?: string | null;
  /** Không có hạng mục (báo giá soạn ở link) → bắt buộc `links` + `subtotal` (Cộng nhập tay); có hạng mục thì BE bỏ qua `subtotal`. */
  links?: IQuoteLinkInput[]; subtotal?: number | null;
}
export interface ISalesSettings {
  quoteDiscountLimitPercent: number; quoteTemplateName: string | null; canEditLimit: boolean; canEditTemplate: boolean; updatedAt: string | null; updatedByName: string | null;
}

/** Webhook nhận khách hàng từ hệ thống ngoài — khớp `InboundWebhookDto` (`GET /api/sales/webhooks`). */
export interface IInboundWebhook {
  id: string; name: string; ownerEmployeeId: string; ownerName: string; createdByName: string; channel: AcquisitionChannel;
  platform: string | null; source: string | null; campaign: string | null; secretHint: string; isActive: boolean; createdAt: string;
  lastCalledAt: string | null; createdCount: number; duplicateCount: number; failedCount: number; canEdit: boolean;
}
/** Khoá chỉ trả MỘT lần (tạo / cấp lại). */
export interface IInboundWebhookSecret { webhook: IInboundWebhook; secret: string }
export interface IInboundWebhookRequest {
  name: string; channel: AcquisitionChannel | null; ownerEmployeeId?: string | null; platform?: string | null; source?: string | null; campaign?: string | null; isActive: boolean;
}
export type InboundCallStatus = 'Created' | 'Duplicate' | 'Replayed' | 'Invalid' | 'Unauthorized' | 'Paused' | 'Failed';
export interface IInboundWebhookCall {
  id: string; at: string; status: InboundCallStatus; httpStatus: number; customerId: string | null; customerCode: string | null;
  externalId: string | null; ip: string | null; message: string | null; payload: string | null;
}
