import { Badge } from '@/components/common/badge';
import type { IEmployee } from '../../types/employee.types';

export function AccountBadge({ e }: { e: IEmployee }) {
  if (!e.userId) return <Badge variant="outline" className="text-muted-foreground">Chưa có</Badge>;
  const a = e.account;
  if (!a) return <Badge variant="secondary">Có</Badge>;
  if (!a.isActive) return <Badge variant="outline">Đã khoá</Badge>;
  if (a.invitePending) return <Badge variant="secondary">Chờ nhận lời mời</Badge>;
  if (a.mustChangePassword) return <Badge variant="secondary">Mật khẩu tạm</Badge>;
  return <Badge>Hoạt động</Badge>;
}
