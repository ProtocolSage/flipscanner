'use client';

import { Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode, RefObject } from 'react';

const VARIANT = {
  solid: 'bg-text text-ground',
  lemon: 'bg-lemon text-black disabled:bg-raised disabled:text-soft disabled:opacity-100',
  punch: 'bg-punch text-black',
  raised: 'bg-raised text-text',
  plain: 'text-text',
} as const;

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold transition-transform duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100';

export function Button({ variant = 'raised', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT;
}) {
  return <button type="button" className={`${BASE} min-h-12 px-5 ${VARIANT[variant]} ${className}`} {...props} />;
}

/** Links that look like buttons. */
export const linkButton = (variant: keyof typeof VARIANT) => `${BASE} min-h-12 px-5 ${VARIANT[variant]}`;

export function IconButton({ label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={`${BASE} size-12 ${className}`} {...props} />
  );
}

export const FIELD =
  'w-full min-h-12 rounded-2xl border-0 bg-raised px-4 py-3 text-text placeholder:text-soft aria-[invalid=true]:shadow-[inset_0_0_0_2px_theme(colors.punch)]';

/** Shows a stored photo and frees its URL when the image goes away. */
export function BlobImage({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const attach = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const url = URL.createObjectURL(blob);
      img.src = url;
      return () => {
        img.removeAttribute('src'); // Safari reports a load cut off by the next line as an error.
        URL.revokeObjectURL(url);
      };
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
    <IconButton
      label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
      className={copied ? 'animate-stick bg-lime text-black' : 'text-soft'}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false)
        );
      }}
    >
      {copied ? <Check className="size-5" aria-hidden /> : <Copy className="size-5" aria-hidden />}
    </IconButton>
  );
}

/** A native dialog that rises from the bottom edge, where a thumb can reach it. */
export function Sheet({ dialogRef, title, children }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  title: string;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="mx-auto mb-0 mt-auto w-full max-w-lg rounded-t-[32px] bg-ground p-0 text-text"
    >
      <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6">
        <h2 className="mb-4 font-display text-2xl font-bold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmButton({ children, question, detail, confirmLabel, onConfirm }: {
  children: ReactNode;
  question: string;
  detail: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button className="w-full" onClick={() => ref.current?.showModal()}>{children}</Button>
      <Sheet dialogRef={ref} title={question}>
        <p className="text-soft">{detail}</p>
        <div className="mt-6 grid gap-2">
          <Button
            variant="punch"
            onClick={() => {
              ref.current?.close();
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
          <Button onClick={() => ref.current?.close()}>Keep it</Button>
        </div>
      </Sheet>
    </>
  );
}
