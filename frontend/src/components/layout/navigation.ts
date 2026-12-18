import type { LucideIcon } from 'lucide-react';
import { Banknote, BarChart3, FolderKanban, Handshake, Bell, Bot, MessageSquare, Newspaper, FolderOpen, Boxes, Building2, CalendarClock, CheckSquare, Clock, FileText, History, Landmark, Server, LayoutDashboard, FileSignature, FileSpreadsheet, Palmtree, ReceiptText, Target, UserRound, Users, Wallet, Webhook, Wrench } from 'lucide-react';
import { PATHS } from '@/config/paths';
import { SOCIAL_MENU_PLATFORMS } from '@/config/social-platforms';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Nền tảng chưa hỗ trợ (TEST-300): mục làm mờ + nhãn "Sắp có", vẫn bấm được (trang "Chưa hỗ trợ"). */
  soon?: boolean;
}
// Vai trò được thấy mục nào: theo PAGE_ROLES (config/access.ts) — cùng nguồn với chặn route.

export interface NavGroup {
  title: string;
  items: NavItem[];
}

/**
 * Menu sidebar (nhóm → mục). Cũng dùng cho hộp tìm nhanh Ctrl/⌘ + K.
 * Thêm màn hình mới: tạo features/<x>, thêm route trong routes/router.tsx, rồi thêm dòng ở đây.
 */
export const NAVIGATION: NavGroup[] = [
  {
    title: 'Chung',
    items: [
      { to: PATHS.dashboard, label: 'Tổng quan', icon: LayoutDashboard },
      { to: PATHS.office, label: 'Văn phòng 3D', icon: Building2 },
      { to: PATHS.profile, label: 'Hồ sơ cá nhân', icon: UserRound }, // ẩn khi tài khoản không gắn hồ sơ nhân viên (useNavigation)
      { to: PATHS.notifications, label: 'Thông báo', icon: Bell },
      { to: PATHS.news, label: 'Bảng tin', icon: Newspaper },
      { to: PATHS.chat, label: 'Tin nhắn', icon: MessageSquare },
      { to: PATHS.aiAccess, label: 'Kết nối AI', icon: Bot },
      { to: PATHS.mcpTools, label: 'Công cụ AI (MCP)', icon: Wrench }, // mọi nhân viên: danh mục tool của máy chủ MCP (tham chiếu; quyền thật Api kiểm tra)
      { to: PATHS.salesWebhooks, label: 'Webhook khách hàng', icon: Webhook }, // mọi nhân viên: kết nối hệ thống ngoài đẩy khách vào Khách hàng (quyền kiểm ở back-end)
    ],
  },
  {
    title: 'Công việc',
    items: [
      { to: PATHS.attendance, label: 'Chấm công', icon: Clock },
      { to: PATHS.leave, label: 'Nghỉ phép', icon: Palmtree },
      { to: PATHS.approvals, label: 'Phê duyệt', icon: CheckSquare },
      { to: PATHS.meetings, label: 'Phòng họp', icon: CalendarClock },
      { to: PATHS.documents, label: 'Tài liệu', icon: FolderOpen },
      { to: PATHS.assets, label: 'Tài sản', icon: Boxes }, // HR: quản lý thiết bị / dịch vụ; người khác: tài sản của mình
      { to: PATHS.projects, label: 'Dự án', icon: FolderKanban }, // thành viên + quản lý; HR / Ban giám đốc thấy tất cả (back-end)
      { to: PATHS.finance, label: 'Tài chính', icon: Banknote }, // mọi người: đề nghị chi; quyền tài chính theo chức vụ: sổ thu chi (kiểm tra ở back-end)
      { to: PATHS.payslips, label: 'Phiếu lương', icon: Wallet },
    ],
  },
  {
    // Mỗi màn một trang (TEST-319). Ai cũng vào được; dữ liệu thấy theo người phụ trách + cấp dưới / quyền tài chính (kiểm tra ở back-end).
    title: 'Kinh doanh',
    items: [
      { to: PATHS.salesCustomers, label: 'Khách hàng', icon: Handshake },
      { to: PATHS.salesOpportunities, label: 'Cơ hội', icon: Target },
      { to: PATHS.salesQuotes, label: 'Báo giá', icon: FileSpreadsheet },
      { to: PATHS.salesContracts, label: 'Hợp đồng bán', icon: FileSignature },
      { to: PATHS.salesReceivables, label: 'Công nợ', icon: ReceiptText },
    ],
  },
  {
    // Mỗi nền tảng có trang riêng một mục (TEST-207, YouTube TEST-300) — tên / đường dẫn / icon từ SOCIAL_PLATFORMS; chưa hỗ trợ → "Sắp có". Chỉ HR + người giữ tài khoản MXH thấy (useNavigation).
    title: 'Mạng xã hội',
    items: SOCIAL_MENU_PLATFORMS.map((p) => ({ to: p.path, label: p.name, icon: p.icon, soon: !p.supported })),
  },
  {
    title: 'Tổ chức',
    items: [
      { to: PATHS.employees, label: 'Nhân viên', icon: Users },
      { to: PATHS.contracts, label: 'Hợp đồng', icon: FileText }, // HR: tất cả; nhân viên: của mình (quyền kiểm tra ở back-end)
      { to: PATHS.payroll, label: 'Bảng lương', icon: Landmark },
      { to: PATHS.reports, label: 'Báo cáo', icon: BarChart3 },
      { to: PATHS.audit, label: 'Lịch sử thay đổi', icon: History },
    ],
  },
  {
    title: 'Quản trị',
    items: [
      { to: PATHS.system, label: 'Hệ thống', icon: Server }, // chỉ admin: tài liệu API, log, mail server, tình trạng dịch vụ
      { to: PATHS.webhooks, label: 'Webhook nhận dữ liệu', icon: Webhook }, // chỉ admin: endpoint nhận dữ liệu từ bên ngoài + tham số (TEST-326)
    ],
  },
];
