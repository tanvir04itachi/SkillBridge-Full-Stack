'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';

import { Button } from './button';

interface ConfirmDialogProps {
  title: string;
  /** Names the thing that is affected (UI-05). */
  message: string;
  confirmLabel: string;
  /** Use "primary" when nothing is lost. */
  variant?: 'danger' | 'primary';
  isBusy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Show it only while it is needed. The browser keeps the focus inside and closes it with Escape. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { title, message, confirmLabel, variant = 'danger', isBusy, onConfirm, onClose } = props;
  const t = useTranslations('common');
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={onClose}
      className="backdrop:bg-ink/60 m-auto w-[min(30rem,calc(100%-2rem))] bg-white p-6"
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-text`} className="mt-2">
        {message}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button variant={variant} isBusy={isBusy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
