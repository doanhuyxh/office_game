import { useEffect, useState } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import { Plus, Webhook } from 'lucide-react';
import { Button } from '@/components/common/button';
import { PageHeader, PageToolbar } from '@/components/layout/PageHeader';
import { PATHS } from '@/config/paths';
import { ContractSheet } from '../contract-sheet';
import { ContractsTab } from '../contracts-tab';
import { CustomerSheet } from '../customer-sheet';
import { CustomersTab } from '../customers-tab';
import { OpportunitiesTab } from '../opportunities-tab';
import { QuoteSheet } from '../quote-sheet';
import { QuotesTab } from '../quotes-tab';
import { ReceivablesTab } from '../receivables-tab';

type Section = 'customers' | 'opportunities' | 'quotes' | 'contracts' | 'receivables';

const TITLE: Record<Section, string> = {
  customers: 'Khách hàng', opportunities: 'Cơ hội', quotes: 'Báo giá', contracts: 'Hợp đồng bán', receivables: 'Công nợ',
};
const ADD: Partial<Record<Section, string>> = {
  customers: 'Thêm khách', opportunities: 'Thêm cơ hội', quotes: 'Báo giá mới', contracts: 'Tạo hợp đồng',
};

function SalesSection({ section }: { section: Section }) {
  const search = useSearch({ strict: false }) as { customer?: string };
  const [creating, setCreating] = useState(false);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [contractId, setContractId] = useState<string | null>(null);
  const [quoteId, setQuoteId] = useState<string | null>(null);
  useEffect(() => { if (search.customer) setCustomerId(search.customer); }, [search.customer]);
  const addLabel = ADD[section];
  const done = () => setCreating(false);
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHeader title={TITLE[section]} />
      {addLabel && (
        <PageToolbar actions={
          <>
            {section === 'customers' && <Button size="sm" variant="outline" asChild><Link to={PATHS.salesWebhooks}><Webhook /> Webhook</Link></Button>}
            <Button size="sm" onClick={() => setCreating(true)}><Plus /> {addLabel}</Button>
          </>
        } />
      )}
      {section === 'customers' && <CustomersTab creating={creating} onCreatedClose={done} onOpen={setCustomerId} />}
      {section === 'opportunities' && <OpportunitiesTab creating={creating} onCreatedClose={done} />}
      {section === 'quotes' && <QuotesTab creating={creating} onCreatedClose={done} onOpen={setQuoteId} />}
      {section === 'contracts' && <ContractsTab creating={creating} onCreatedClose={done} onOpen={setContractId} />}
      {section === 'receivables' && <ReceivablesTab onOpenContract={setContractId} />}
      <CustomerSheet id={customerId} onClose={() => setCustomerId(null)} onOpenContract={(id) => { setCustomerId(null); setContractId(id); }}
        onOpenCustomer={setCustomerId} />
      <QuoteSheet id={quoteId} onClose={() => setQuoteId(null)} onOpen={setQuoteId} onOpenContract={(id) => { setQuoteId(null); setContractId(id); }} />
      <ContractSheet id={contractId} onClose={() => setContractId(null)} onOpenCustomer={(id) => { setContractId(null); setCustomerId(id); }} />
    </div>
  );
}

export const SalesCustomersPage = () => <SalesSection section="customers" />;
export const SalesOpportunitiesPage = () => <SalesSection section="opportunities" />;
export const SalesQuotesPage = () => <SalesSection section="quotes" />;
export const SalesContractsPage = () => <SalesSection section="contracts" />;
export const SalesReceivablesPage = () => <SalesSection section="receivables" />;
