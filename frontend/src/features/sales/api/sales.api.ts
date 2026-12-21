import { http, httpPost, httpUpload, pageQs } from '@/services/api-client';
import type { IPaged, IPageQuery } from '@/types/api';
import type {
  ContractStatus, IActivity, IAppendixRequest, IActivityRequest, ICollectRequest, IContactRequest, IContract, IContractDetail, IContractRequest, IContractUpdate, ICustomer,
  ICustomerDetail, ICustomerFilters, ICustomerRequest, IInboundWebhook, IInboundWebhookCall, IInboundWebhookRequest, IInboundWebhookSecret, ITouchRequest, ITouchResult, IMergeRequest, IMergeResult, IInstallmentInput, IOpportunity, IOpportunityRequest, InstallmentState, IQuote, IQuoteDetail, IQuoteRequest, IReceivables, ISalesSettings,
  QuoteStatus,
} from '../types/sales.types';

const base = '/api/sales';
const send = <T>(method: string, url: string, body?: unknown) => http<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const qs = (o: Record<string, string | number | boolean | undefined | null>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

export const salesKeys = {
  all: ['sales'] as const,
  customers: (search: string, inactive: boolean, q: IPageQuery, f?: ICustomerFilters) => ['sales', 'customers', search, inactive, q, f ?? {}] as const,
  customer: (id: string) => ['sales', 'customer', id] as const,
  opportunities: ['sales', 'opportunities'] as const,
  contracts: (search: string, status: ContractStatus | undefined, q: IPageQuery) => ['sales', 'contracts', search, status, q] as const,
  contract: (id: string) => ['sales', 'contract', id] as const,
  receivables: (state: InstallmentState | undefined) => ['sales', 'receivables', state] as const,
  upcoming: ['sales', 'upcoming'] as const,
  quotes: (search: string, status: QuoteStatus | undefined, customerId: string | undefined, q: IPageQuery) => ['sales', 'quotes', search, status, customerId, q] as const,
  quote: (id: string) => ['sales', 'quote', id] as const,
  settings: ['sales', 'settings'] as const,
  webhooks: ['sales', 'webhooks'] as const,
  webhookCalls: (id: string) => ['sales', 'webhooks', id, 'calls'] as const,
};

export const salesApi = {
  webhooks: () => http<IInboundWebhook[]>(`${base}/webhooks`),
  createWebhook: (b: IInboundWebhookRequest) => httpPost<IInboundWebhookSecret>(`${base}/webhooks`, b),
  updateWebhook: (id: string, b: IInboundWebhookRequest) => send<IInboundWebhook>('PUT', `${base}/webhooks/${id}`, b),
  deleteWebhook: (id: string) => send<void>('DELETE', `${base}/webhooks/${id}`),
  rotateWebhookSecret: (id: string) => httpPost<IInboundWebhookSecret>(`${base}/webhooks/${id}/secret`, {}),
  webhookCalls: (id: string) => http<IInboundWebhookCall[]>(`${base}/webhooks/${id}/calls`),
  customers: (search: string, inactive: boolean, q: IPageQuery, f?: ICustomerFilters) =>
    http<IPaged<ICustomer>>(`${base}/customers?${pageQs(q)}&${qs({ search, includeInactive: inactive || undefined, ...f })}`),
  customer: (id: string) => http<ICustomerDetail>(`${base}/customers/${id}`),
  saveCustomer: (id: string | undefined, b: ICustomerRequest): Promise<unknown> => (id ? send('PUT', `${base}/customers/${id}`, b) : httpPost<string>(`${base}/customers`, b)),
  addContact: (customerId: string, b: IContactRequest) => httpPost<string>(`${base}/customers/${customerId}/contacts`, b),
  updateContact: (id: string, b: IContactRequest) => send<void>('PUT', `${base}/contacts/${id}`, b),
  deleteContact: (id: string) => send<void>('DELETE', `${base}/contacts/${id}`),
  mergeCustomer: (customerId: string, b: IMergeRequest) => httpPost<IMergeResult>(`${base}/customers/${customerId}/merge`, b),
  addTouch: (customerId: string, b: ITouchRequest) => httpPost<ITouchResult>(`${base}/customers/${customerId}/touches`, b),
  addActivity: (customerId: string, b: IActivityRequest) => httpPost<string>(`${base}/customers/${customerId}/activities`, b),
  upcoming: () => http<IActivity[]>(`${base}/activities/upcoming`),
  opportunities: () => http<IOpportunity[]>(`${base}/opportunities`),
  saveOpportunity: (id: string | undefined, b: IOpportunityRequest): Promise<unknown> =>
    (id ? send('PUT', `${base}/opportunities/${id}`, b) : httpPost<string>(`${base}/opportunities`, b)),
  contracts: (search: string, status: ContractStatus | undefined, q: IPageQuery) => http<IPaged<IContract>>(`${base}/contracts?${pageQs(q)}&${qs({ search, status })}`),
  contract: (id: string) => http<IContractDetail>(`${base}/contracts/${id}`),
  createContract: (b: IContractRequest) => httpPost<string>(`${base}/contracts`, b),
  updateContract: (id: string, b: IContractUpdate) => send<void>('PUT', `${base}/contracts/${id}`, b),
  addInstallment: (contractId: string, b: IInstallmentInput) => httpPost<string>(`${base}/contracts/${contractId}/installments`, b),
  cancelInstallment: (id: string, reason: string) => httpPost<void>(`${base}/installments/${id}/cancel`, { reason }),
  createAppendix: (contractId: string, b: IAppendixRequest) => httpPost<string>(`${base}/contracts/${contractId}/appendices`, b),
  cancelAppendix: (id: string, reason: string) => httpPost<void>(`${base}/appendices/${id}/cancel`, { reason }),
  collect: (id: string, b: ICollectRequest) => httpPost<string>(`${base}/installments/${id}/collect`, b),
  receivables: (state: InstallmentState | undefined) => http<IReceivables>(`${base}/receivables?${qs({ state })}`),
  quotes: (search: string, status: QuoteStatus | undefined, customerId: string | undefined, q: IPageQuery) =>
    http<IPaged<IQuote>>(`${base}/quotes?${pageQs(q)}&${qs({ search, status, customerId })}`),
  quote: (id: string) => http<IQuoteDetail>(`${base}/quotes/${id}`),
  saveQuote: (id: string | undefined, b: IQuoteRequest): Promise<unknown> => (id ? send('PUT', `${base}/quotes/${id}`, b) : httpPost<string>(`${base}/quotes`, b)),
  submitQuote: (id: string) => httpPost<IQuote>(`${base}/quotes/${id}/submit`, {}),
  quoteSent: (id: string) => httpPost<void>(`${base}/quotes/${id}/sent`, {}),
  quoteResult: (id: string, accepted: boolean, note?: string | null) => httpPost<void>(`${base}/quotes/${id}/result`, { accepted, note: note || null }),
  reviseQuote: (id: string) => httpPost<string>(`${base}/quotes/${id}/revise`, {}),
  cancelQuote: (id: string) => httpPost<void>(`${base}/quotes/${id}/cancel`, {}),
  quoteDocxUrl: (id: string) => `${base}/quotes/${id}/export.docx`,
  quoteXlsxUrl: (id: string) => `${base}/quotes/${id}/export.xlsx`,
  settings: () => http<ISalesSettings>(`${base}/settings`),
  saveSettings: (quoteDiscountLimitPercent: number) => send<void>('PUT', `${base}/settings`, { quoteDiscountLimitPercent }),
  uploadQuoteTemplate: (file: File) => httpUpload<void>(`${base}/settings/quote-template`, file),
  deleteQuoteTemplate: () => send<void>('DELETE', `${base}/settings/quote-template`),
  quoteFields: () => http<{ name: string; description: string; example: string }[]>(`${base}/settings/quote-template/fields`),
  defaultQuoteTemplateUrl: `${base}/settings/quote-template/default`,
};
