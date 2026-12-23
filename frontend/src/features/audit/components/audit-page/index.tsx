import { useState } from 'react';
import { History } from 'lucide-react';
import { Card, CardContent } from '@/components/common/card';
import { Input } from '@/components/common/input';
import { TablePagination, usePageState } from '@/components/common/pagination';
import { SelectField } from '@/components/common/SelectField';
import { Spinner } from '@/components/feedback/Spinner';
import { PageHeader } from '@/components/layout/PageHeader';
import { useDebounce } from '@/hooks/useDebounce';
import { useChangesPage } from '../../hooks/useAudit';
import { ENTITY_LABEL } from '../../utils/labels';
import { ChangeItem, useChangeNames } from '../change-item';

const ENTITY_OPTIONS = Object.entries(ENTITY_LABEL).map(([value, label]) => ({ value, label }));

export function AuditPage() {
  const [entity, setEntity] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 300);
  const pg = usePageState('audit-changes', `${entity ?? ''}|${debounced}`);
  const changes = useChangesPage({ entity, search: debounced }, pg.query);
  const names = useChangeNames();
  const rows = changes.data?.items ?? [];

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Lịch sử thay đổi" />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56"><SelectField id="au-entity" label="Loại dữ liệu" value={entity} onChange={setEntity} options={ENTITY_OPTIONS} allowEmpty emptyLabel="— Tất cả —" /></div>
        <Input className="w-72" placeholder="Tìm theo tên đối tượng hoặc người sửa…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm" />
      </div>
      <Card>
        <CardContent>
          {changes.isLoading ? <Spinner /> : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground"><History className="size-8" />Chưa có thay đổi nào.</div>
          ) : rows.map((c) => <ChangeItem key={c.id} c={c} names={names} />)}
          <TablePagination state={pg} total={changes.data?.total} unit="thay đổi" className="mt-1 px-0 pb-0" />
        </CardContent>
      </Card>
    </div>
  );
}
