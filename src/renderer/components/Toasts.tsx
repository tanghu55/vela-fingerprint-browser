import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAppShell } from '../state/AppContext';
import type { ToastKind } from '../state/AppContext';
import { cx, IconButton } from './ui';

const ICONS: Record<ToastKind, LucideIcon> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info
};

export function Toasts() {
  const { toasts, dismissToast } = useAppShell();

  return createPortal(
    <div className="toasts" aria-live="polite" aria-label="通知">
      <AnimatePresence initial={false}>
        {toasts.map((item) => {
          const Icon = ICONS[item.kind] ?? Info;
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96, transition: { duration: 0.16, ease: 'easeIn' } }}
              transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }}
              className={cx('toast', 'toast--' + item.kind)}
              role={item.kind === 'error' ? 'alert' : 'status'}
            >
              <span className="toast__icon"><Icon size={17} strokeWidth={2.1} /></span>
              <span className="toast__message">{item.message}</span>
              <IconButton size="sm" label="关闭通知" className="toast__close" onClick={() => dismissToast(item.id)}>
                <X size={14} />
              </IconButton>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
}
