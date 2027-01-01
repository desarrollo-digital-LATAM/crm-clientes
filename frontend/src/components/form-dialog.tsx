'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function FormDialog({ labelledBy, className, onClose, children, dirty=false }: {
  labelledBy: string; className: string; onClose: () => void; children: ReactNode;
  dirty?:boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const changed = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus();
    return () => dialog.close();
  }, []);

  function dismiss() {
    if ((changed.current || dirty) && !window.confirm('Hay cambios sin guardar. ¿Descartarlos y cerrar?')) return;
    onClose();
  }

  return (
    <dialog ref={ref} aria-labelledby={labelledBy}
      className={`fixed inset-0 m-0 max-h-none max-w-none bg-transparent text-[var(--foreground)] backdrop:bg-slate-950/45 open:flex ${className}`}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onChangeCapture={() => { changed.current = true; }}
      onClick={(event) => {
        if (event.target === event.currentTarget || (event.target as Element).closest('[data-dismiss]')) dismiss();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], [tabindex]',
        )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
        const first = controls[0], last = controls.at(-1);
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      {children}
    </dialog>
  );
}
