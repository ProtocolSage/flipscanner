'use client';

import { Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

const VARIANT = {
  primary: 'bg-foil text-velvet hover:bg-[#ffcb60] active:bg-[#dfa42c]',
  secondary: 'border border-seam bg-case text-paper hover:border-mist active:bg-velvet',
  quiet: 'text-mist hover:text-paper active:text-paper',
  danger: 'border border-coral/60 text-coral hover:bg-coral/10',
} as const;

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANT }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT[variant]} ${className}`}
      {...props}
    />
  );
}

export const FIELD =
  'w-full min-h-11 rounded-lg border border-seam bg-velvet px-3 py-2 text-paper placeholder:text-mist/70';

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-seam pt-5">
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Shows a stored photo and frees its URL when the image goes away. */
export function BlobImage({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const attach = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const url = URL.createObjectURL(blob);
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob]
  );
  // eslint-disable-next-line @next/next/no-img-element -- next/image can't load blob URLs
  return <img ref={attach} alt={alt} className={className} />;
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <Button
      variant="quiet"
      className="-mr-3 px-3 text-sm"
      aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false)
        );
      }}
    >
      {copied ? <Check className="size-4 text-mint" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

export function ConfirmButton({
  label,
  question,
  detail,
  confirmLabel,
  onConfirm,
}: {
  label: ReactNode;
  question: string;
  detail: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button variant="danger" onClick={() => ref.current?.showModal()}>
        {label}
      </Button>
      <dialog
        ref={ref}
        aria-label={question}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-seam bg-case p-5 text-paper"
      >
        <p className="text-lg font-bold">{question}</p>
        <p className="mt-2 text-mist">{detail}</p>
        <div className="mt-5 flex justify-end gap-3">
          <Button onClick={() => ref.current?.close()}>Keep it</Button>
          <Button
            variant="danger"
            onClick={() => {
              ref.current?.close();
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </dialog>
    </>
  );
}
