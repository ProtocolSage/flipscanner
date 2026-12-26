'use client';

import { useEffect, useState } from 'react';
import type { Work } from '@/lib/progress';

function Seconds({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  // Hidden from screen readers, which would otherwise read out every second.
  return <span aria-hidden className="tabular-nums">{Math.max(0, Math.round((now - since) / 1000))}s</span>;
}

/** Live news with a running clock, so a wait never looks like a freeze. */
export function Working({ work, className = '' }: { work: Work; className?: string }) {
  return (
    <span className={`flex items-baseline gap-2 ${className}`}>
      <span className="min-w-0 truncate">{work.text}</span>
      {work.since !== null && <Seconds since={work.since} />}
    </span>
  );
}
