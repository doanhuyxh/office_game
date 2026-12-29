import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { httpDownload } from '@/services/api-client';
import { errorMessage } from '@/utils/errors';
import { documentApi } from '../api/document.api';
import type { IAssetRow } from '../types/document.types';
import { downloadInFrame } from '../utils/download';

export interface IBulkDownload {
  running: boolean;
  done: number;
  total: number;
  current: string;
  failed: { id: string; name: string; reason: string }[];
}

export function useBulkDownload() {
  const [state, setState] = useState<IBulkDownload | null>(null);
  const busy = useRef(false);

  const start = async (rows: IAssetRow[]) => {
    if (busy.current || rows.length === 0) return;
    busy.current = true;
    const failed: IBulkDownload['failed'] = [];
    for (const [i, r] of rows.entries()) {
      setState({ running: true, done: i, total: rows.length, current: r.fileName, failed: [...failed] });
      try {
        const file = await documentApi.fileUrl(r.id, undefined, true);
        if (file.watermarked) await httpDownload(file.url, file.fileName);
        else await downloadInFrame(file.url);
      } catch (e) {
        failed.push({ id: r.id, name: r.fileName, reason: errorMessage(e) });
      }
    }
    busy.current = false;
    setState({ running: false, done: rows.length, total: rows.length, current: '', failed });
    if (failed.length) toast.error(`${failed.length}/${rows.length} file không tải được`);
    else toast.success(`Đã gửi ${rows.length} file cho trình duyệt tải`);
  };

  return { state, start, clear: () => { if (!busy.current) setState(null); } };
}
