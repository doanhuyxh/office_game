import type { LucideIcon } from 'lucide-react';
import { Banknote, BarChart3, FolderKanban, Handshake, Bell, Bot, MessageSquare, Newspaper, FolderOpen, Boxes, Building2, CalendarClock, CheckSquare, Clock, FileText, History, Landmark, Server, LayoutDashboard, FileSignature, FileSpreadsheet, Palmtree, ReceiptText, Target, UserRound, Users, Wallet, Webhook, Wrench } from 'lucide-react';
import { PATHS } from '@/config/paths';
import { SOCIAL_MENU_PLATFORMS } from '@/config/social-platforms';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  soon?: boolean;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAVIGATION: NavGroup[] = [
  {
    title: 'Chung',
    items: [
      { to: PATHS.dashboard, label: 'Tổng quan', icon: LayoutDashboard },
      { to: PATHS.office, label: 'Văn phòng 3D', icon: Building2 },
      { to: PATHS.profile, label: 'Hồ sơ cá nhân', icon: UserRound },
      { to: PATHS.notifications, label: 'Thông báo', icon: Bell },
      { to: PATHS.news, label: 'Bảng tin', icon: Newspaper },
      { to: PATHS.chat, label: 'Tin nhắn', icon: MessageSquare },
      { to: PATHS.aiAccess, label: 'Kết nối AI', icon: Bot },
      { to: PATHS.mcpTools, label: 'Công cụ AI (MCP)', icon: Wrench },
      { to: PATHS.salesWebhooks, label: 'Webhook khách hàng', icon: Webhook },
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
      { to: PATHS.assets, label: 'Tài sản', icon: Boxes },
      { to: PATHS.projects, label: 'Dự án', icon: FolderKanban },
      { to: PATHS.finance, label: 'Tài chính', icon: Banknote },
      { to: PATHS.payslips, label: 'Phiếu lương', icon: Wallet },
    ],
  },
  {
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
    title: 'Mạng xã hội',
    items: SOCIAL_MENU_PLATFORMS.map((p) => ({ to: p.path, label: p.name, icon: p.icon, soon: !p.supported })),
  },
  {
    title: 'Tổ chức',
    items: [
      { to: PATHS.employees, label: 'Nhân viên', icon: Users },
      { to: PATHS.contracts, label: 'Hợp đồng', icon: FileText },
      { to: PATHS.payroll, label: 'Bảng lương', icon: Landmark },
      { to: PATHS.reports, label: 'Báo cáo', icon: BarChart3 },
      { to: PATHS.audit, label: 'Lịch sử thay đổi', icon: History },
    ],
  },
  {
    title: 'Quản trị',
    items: [
      { to: PATHS.system, label: 'Hệ thống', icon: Server },
      { to: PATHS.webhooks, label: 'Webhook nhận dữ liệu', icon: Webhook },
    ],
  },
];
