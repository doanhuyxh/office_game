import { FileSpreadsheet, PencilLine, UserX } from 'lucide-react';
import { SelectionAction, SelectionBar, SelectionLink } from '@/components/common/selection-bar';

export function BulkActionBar({ count, pageAllSelected, total, allMatching, loadingAll, onSelectAll, onClear, onEdit, onExport, onResign }: {
  count: number;
  pageAllSelected: boolean;
  total: number;
  allMatching: boolean;
  loadingAll: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onEdit: () => void;
  onExport: () => void;
  onResign?: () => void;
}) {
  if (count === 0) return null;
  return (
    <SelectionBar count={count} unit="nhân viên" onClear={onClear} data-testid="employee-bulk-bar"
      info={allMatching ? <span>(toàn bộ khớp bộ lọc)</span> : pageAllSelected && total > count && (
        <SelectionLink disabled={loadingAll} onClick={onSelectAll}>
          {loadingAll ? 'Đang tải…' : `Chọn tất cả ${total} nhân viên khớp bộ lọc`}
        </SelectionLink>
      )}>
      <SelectionAction tone="primary" onClick={onEdit}><PencilLine /> Đổi phòng ban / quản lý / chức vụ</SelectionAction>
      <SelectionAction onClick={onExport}><FileSpreadsheet /> Xuất Excel</SelectionAction>
      {onResign && <SelectionAction tone="danger" onClick={onResign}><UserX /> Nghỉ việc</SelectionAction>}
    </SelectionBar>
  );
}
