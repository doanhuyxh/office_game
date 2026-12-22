import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/common/tooltip';

export interface IDeviceInfo {
  device?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

export function DeviceCell({ info, last }: { info: IDeviceInfo; last?: IDeviceInfo }) {
  const lastDiffers = !!last && (!!last.ip || !!last.userAgent) && (last.ip !== info.ip || last.userAgent !== info.userAgent);
  if (!info.device && !info.ip && !lastDiffers) return <span className="text-muted-foreground">—</span>;
  const body = (
    <div className="min-w-0" data-testid="device-cell">
      <div className="truncate">{info.device ?? '—'}</div>
      <div className="font-mono text-xs text-muted-foreground">{info.ip ?? '—'}</div>
    </div>
  );
  if (!info.userAgent && !lastDiffers) return body;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{body}</TooltipTrigger>
      <TooltipContent className="max-w-sm break-all text-left">
        {info.userAgent && <p>{info.userAgent}</p>}
        {lastDiffers && (
          <p className="mt-1">
            Lần dùng cuối: {last.device ?? '—'} · <span className="font-mono">{last.ip ?? '—'}</span>
            {last.userAgent && last.userAgent !== info.userAgent && <span className="block">{last.userAgent}</span>}
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
