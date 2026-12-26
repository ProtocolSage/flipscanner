'use client';

import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { requestUnlock } from '@/lib/api-client';
import { IconButton } from './ui';

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await requestUnlock(code);
      onUnlock();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col justify-between bg-lemon px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(4rem,env(safe-area-inset-top))] text-black">
      <h1 className="font-display text-[min(20.5vw,8rem)] font-extrabold leading-[0.82]">
        Flip
        <br />
        Scanner
      </h1>
      <form
        className="w-full max-w-lg"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="code" className="text-xl font-semibold">Access code</label>
        <p id="code-help" className="mb-3 min-h-12 pt-1" role={error ? 'alert' : undefined}>
          {error ?? 'You only need it once on this phone.'}
        </p>
        <div className="flex items-center gap-2 rounded-full bg-black p-2">
          <input
            id="code"
            type="password"
            autoComplete="current-password"
            value={code}
            aria-describedby="code-help"
            aria-invalid={error !== null}
            onChange={(e) => setCode(e.target.value)}
            className="min-h-12 min-w-0 flex-1 rounded-full bg-black px-4 text-white"
          />
          <IconButton type="submit" label="Unlock" disabled={busy || code.trim() === ''} className="bg-lemon text-black disabled:bg-white/20 disabled:text-white disabled:opacity-100">
            <ArrowRight className="size-6" aria-hidden />
          </IconButton>
        </div>
      </form>
    </main>
  );
}
