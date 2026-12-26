'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { itemHref } from '@/hooks/use-route';
import { money } from '@/lib/pricing';
import { describeWork } from '@/lib/progress';
import type { Snapshot } from '@/lib/scan-store';
import { isReady, isWorking, type ScanRecord } from '@/lib/types';
import { VERDICT_WORD, judge } from '@/lib/verdict';
import { BlobImage, IconButton } from './ui';
import { Working } from './working';

/**
 * Follows a scan from the camera: what Grok is doing, then the answer. Answers
 * come before scans still running, so one is never missed.
 */
export function ScanBanner({ scans, progress }: Pick<Snapshot, 'scans' | 'progress'>) {
  /** Scans that had already ended when the camera opened, or that the user closed. */
  const [seen, setSeen] = useState(() => new Set(scans.filter((s) => !isWorking(s)).map((s) => s.id)));
  const unseen = scans.filter((s) => !seen.has(s.id));
  const scan =
    unseen.find((s) => isReady(s) || s.state.status === 'failed') ??
    unseen.find((s) => s.state.status === 'scanning') ??
    unseen[0];

  return (
    <div role="status">
      {scan && (
        <Banner
          key={scan.id}
          scan={scan}
          progress={progress[scan.id]}
          onDismiss={() => setSeen((s) => new Set(s).add(scan.id))}
        />
      )}
    </div>
  );
}

function look(scan: ScanRecord): { color: string; title: string; name: string } {
  if (isReady(scan)) {
    const { verdict, valuation, sticker } = judge(scan);
    return {
      color: sticker,
      title: verdict ? VERDICT_WORD[verdict.action] : money(valuation.prices.fair),
      name: scan.state.result.analysis.identification.name,
    };
  }
  if (scan.state.status === 'failed') {
    return { color: 'bg-punch', title: 'That scan failed', name: scan.state.message };
  }
  return { color: 'bg-white', title: (scan.state.status === 'scanning' && scan.state.name) || 'Scanning', name: '' };
}

function Banner({ scan, progress, onDismiss }: {
  scan: ScanRecord;
  progress: Snapshot['progress'][string];
  onDismiss: () => void;
}) {
  const { color, title, name } = look(scan);
  const work = describeWork(scan, progress);
  const settled = isReady(scan) || scan.state.status === 'failed';
  const lines: ReactNode[] = [];
  if (name) lines.push(<span key="name" className="block truncate font-medium">{name}</span>);
  if (work) lines.push(<Working key="work" work={work} className="text-[15px] font-medium" />);

  return (
    <div className={`flex animate-drop items-center rounded-[26px] text-black shadow-2xl ${color}`}>
      <a href={itemHref(scan.id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-[26px] p-2.5">
        <span className="relative size-14 shrink-0 overflow-hidden rounded-[18px] bg-black/10">
          {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-full object-cover" />}
          {work && <span aria-hidden className="absolute inset-x-0 h-1 animate-sweep bg-sky" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-display font-extrabold leading-tight ${settled ? 'text-2xl' : 'text-lg'}`}>
            {title}
          </span>
          {lines}
        </span>
      </a>
      {settled && (
        <IconButton label="Dismiss" onClick={onDismiss}>
          <X className="size-5" aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
