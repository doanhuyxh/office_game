import { useState } from 'react';
import type { ISpaceRef } from '../../types/document.types';
import { AssetSheet } from '../asset-sheet';
import { LibraryTab } from '../library-tab';

export function DocumentsBrowser({ initialSpace, onPresent }: { initialSpace?: ISpaceRef | null; onPresent?: (assetId: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <LibraryTab initialSpace={initialSpace ?? null} onOpen={setOpenId} />
      <AssetSheet id={openId} onClose={() => setOpenId(null)} onPresent={onPresent} />
    </>
  );
}
