import React, { createContext, forwardRef, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import './ui.css';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/* ---------------------------------- Button --------------------------------- */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'solid-danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  loading?: boolean;
  full?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, loading, full, className, children, disabled, type = 'button', ...rest }, ref
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={cx('ui-btn', 'ui-btn--' + variant, size !== 'md' && 'ui-btn--' + size, full && 'ui-btn--full', className)} {...rest}>
      {loading ? <Loader2 className="ui-spin" /> : icon}
      {children != null && <span>{children}</span>}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'ghost' | 'outline' | 'soft' | 'danger';
  size?: 'sm' | 'md';
  label: string;
  children: ReactNode;
}
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'ghost', size = 'md', label, className, children, type = 'button', ...rest }, ref
) {
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={cx('ui-icon-btn', variant !== 'ghost' && 'ui-icon-btn--' + variant, size === 'sm' && 'ui-icon-btn--sm', className)} {...rest}>
      {children}
    </button>
  );
});

/* ---------------------------------- Badge ---------------------------------- */
export function Badge({ tone = 'neutral', dot, children, className }: { tone?: 'neutral' | 'accent' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger'; dot?: boolean; children: ReactNode; className?: string }) {
  return <span className={cx('ui-badge', tone !== 'neutral' && 'ui-badge--' + tone, className)}>{dot && <span className="ui-badge__dot" />}{children}</span>;
}

/* ---------------------------------- Toggle --------------------------------- */
export function Toggle({ checked, onChange, disabled, label, className }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; label?: ReactNode; className?: string }) {
  return (
    <label className={cx('ui-toggle', className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ui-toggle__track" />
      {label != null && <span className="ui-toggle__label">{label}</span>}
    </label>
  );
}

/* ---------------------------------- Fields --------------------------------- */
export function Field({ label, hint, error, required, htmlFor, children, className }: { label?: ReactNode; hint?: ReactNode; error?: string; required?: boolean; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('ui-field', className)}>
      {label != null && <label className="ui-field__label" htmlFor={htmlFor}>{label}{required && <span className="ui-field__req">*</span>}</label>}
      {children}
      {error ? <p className="ui-field__error">{error}</p> : hint ? <p className="ui-field__hint">{hint}</p> : null}
    </div>
  );
}
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('ui-input', className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx('ui-textarea', className)} {...rest} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return <select ref={ref} className={cx('ui-select', className)} {...rest}>{children}</select>;
});

/* -------------------------------- Segmented -------------------------------- */
export interface SegmentOption<T extends string | number> { label: ReactNode; value: T; icon?: ReactNode; title?: string }
export function Segmented<T extends string | number>({ options, value, onChange, size = 'md', tone = 'default', full, className }: { options: SegmentOption<T>[]; value: T; onChange: (value: T) => void; size?: 'sm' | 'md'; tone?: 'default' | 'accent'; full?: boolean; className?: string }) {
  return (
    <div role="radiogroup" className={cx('ui-segmented', size === 'sm' && 'ui-segmented--sm', tone === 'accent' && 'ui-segmented--accent', full && 'ui-segmented--full', className)}>
      {options.map((option) => (
        <button key={String(option.value)} type="button" role="radio" aria-checked={option.value === value} title={option.title} className={cx('ui-segmented__item', option.value === value && 'is-active')} onClick={() => onChange(option.value)}>
          {option.icon}{option.label}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------- Spinner --------------------------------- */
export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <span className={cx('ui-spinner', className)} style={{ width: size, height: size }} aria-label="加载中" />;
}

/* ---------------------------------- Modal ---------------------------------- */
export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
  showClose?: boolean;
  className?: string;
  bodyClassName?: string;
}
export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', closeOnBackdrop = true, showClose = true, className, bodyClassName }: ModalProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCloseRef.current(); } };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true });
    }, 30);
    return () => { document.removeEventListener('keydown', onKey); window.clearTimeout(timer); previous?.focus?.({ preventScroll: true }); };
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="ui-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={(e) => { if (closeOnBackdrop && e.target === e.currentTarget) onClose(); }}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} tabIndex={-1} className={cx('ui-modal', 'ui-modal--' + size, className)} initial={{ opacity: 0, y: 18, scale: 0.975 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }} transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }}>
            {(title != null || showClose) && (
              <div className="ui-modal__head">
                <div>
                  {title != null && <h2 id={titleId} className="ui-modal__title">{title}</h2>}
                  {subtitle != null && <p className="ui-modal__subtitle">{subtitle}</p>}
                </div>
                {showClose && <IconButton label="关闭" onClick={onClose}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg></IconButton>}
              </div>
            )}
            <div className={cx('ui-modal__body', bodyClassName)}>{children}</div>
            {footer && <div className="ui-modal__footer">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ---------------------------------- Empty ---------------------------------- */
export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('ui-empty', className)}>
      {icon && <div className="ui-empty__icon">{icon}</div>}
      <h3 className="ui-empty__title">{title}</h3>
      {description && <p className="ui-empty__desc">{description}</p>}
      {action && <div className="ui-empty__action">{action}</div>}
    </div>
  );
}

/* --------------------------------- Tooltip -------------------------------- */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return <span title={typeof content === 'string' ? content : undefined} style={{ display: 'inline-flex' }}>{children}</span>;
}
export const VelaUIContext = createContext<null>(null);
export function useVelaUI() { return useContext(VelaUIContext); }
export { useState };
