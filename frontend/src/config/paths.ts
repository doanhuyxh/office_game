/** Đường dẫn các màn hình. Dùng thay chuỗi cứng khi navigate / Link. */
export const PATHS = {
  dashboard: '/',
  office: '/office',
  attendance: '/attendance',
  leave: '/leave',
  approvals: '/approvals',
  employees: '/employees',
  contracts: '/contracts',
  reports: '/reports',
  meetings: '/meetings',
  documents: '/documents',
  assets: '/assets',
  /** Chi tiết kênh YouTube + danh sách video (TEST-297) — HR + người giữ kênh; `?video=<id>` mở chi tiết video. */
  assetsYoutubeChannel: '/assets/youtube/$channelId',
  /** Link cũ (chuông / email trước TEST-207) — chuyển hướng sang `socialFacebook`. */
  social: '/social',
  /** Mỗi nền tảng mạng xã hội một trang (TEST-207) — tên / trạng thái hỗ trợ ở `config/social-platforms.ts`. */
  socialFacebook: '/social/facebook',
  /** Chi tiết Fanpage Facebook + bài viết đồng bộ từ Facebook (TEST-206). */
  socialFacebookPage: '/social/facebook/pages/$pageId',
  socialZaloOa: '/social/zalo-oa',
  socialTiktok: '/social/tiktok',
  /** Kênh YouTube dạng thẻ (TEST-300) — HR: mọi kênh; nhân viên: kênh mình đang giữ. Quản lý kênh vẫn ở Tài sản → MXH → YouTube. */
  socialYoutube: '/social/youtube',
  finance: '/finance',
  /** Link cũ (chuông / email trước TEST-319): `?tab=x` → `/sales/x`, `?customer=id` → `salesCustomers`. */
  sales: '/sales',
  /** Kinh doanh — mỗi màn một trang (TEST-319), nhóm menu "Kinh doanh". `?customer=<id>` mở thẳng sheet khách (mọi trang con). */
  salesCustomers: '/sales/customers',
  salesOpportunities: '/sales/opportunities',
  salesQuotes: '/sales/quotes',
  salesContracts: '/sales/contracts',
  salesReceivables: '/sales/receivables',
  /** Webhook nhận khách hàng từ hệ thống ngoài — menu Chung, dưới "Công cụ AI (MCP)". */
  salesWebhooks: '/sales/webhooks',
  projects: '/projects',
  audit: '/audit',
  payroll: '/payroll',
  payslips: '/payslips',
  profile: '/profile',
  notifications: '/notifications',
  chat: '/chat',
  news: '/news',
  aiAccess: '/ai-access',
  mcpTools: '/mcp-tools',
  system: '/system',
  webhooks: '/webhooks',
  oauthAuthorize: '/oauth/authorize',
  login: '/login',
  changePassword: '/change-password',
  setupTwoFactor: '/setup-2fa',
  forgotPassword: '/forgot-password',
  acceptInvite: '/accept-invite',
  resetPassword: '/reset-password',
  /** Trang công khai gửi tệp vào bình luận việc qua link (TEST-175) — không cần đăng nhập. */
  uploadLink: '/u/$token',
  /** Trang công khai xem trang sổ tay được chia sẻ (TEST-229, `?page=`) — không cần đăng nhập. */
  wikiShare: '/s/$token',
} as const;
