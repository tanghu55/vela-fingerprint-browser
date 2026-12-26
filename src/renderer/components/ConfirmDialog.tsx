import { useRef } from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import { useAppShell } from '../state/AppContext';
import type { ConfirmRequest } from '../state/AppContext';
import { Button, cx, Modal } from './ui';

export function ConfirmDialog() {
  const { confirmRequest, resolveConfirm } = useAppShell();
  const lastRequestRef = useRef<ConfirmRequest | null>(null);
  if (confirmRequest) lastRequestRef.current = confirmRequest;
  const current = confirmRequest ?? lastRequestRef.current;
  const danger = current?.tone === 'danger';

  return (
    <Modal
      open={!!confirmRequest}
      onClose={() => resolveConfirm(false)}
      size="sm"
      className="confirm-modal"
      bodyClassName="confirm-modal__body"
      showClose={false}
      title={current ? (
        <span className={cx('confirm__heading', danger && 'is-danger')}>
          <span className="confirm__icon">
            {danger ? <TriangleAlert size={21} strokeWidth={2} /> : <Info size={21} strokeWidth={2} />}
          </span>
          <span className="confirm__heading-text">
            <span className="confirm__eyebrow">{danger ? '请谨慎确认' : '操作确认'}</span>
            <span className="confirm__title">{current.title}</span>
          </span>
        </span>
      ) : undefined}
    >
      {current && (
        <div className="confirm">
          <p className="confirm__text">{current.message}</p>
          <div className="confirm__actions">
            <Button variant="secondary" autoFocus={danger} onClick={() => resolveConfirm(false)}>
              {current.cancelLabel || '取消'}
            </Button>
            <Button variant={danger ? 'solid-danger' : 'primary'} autoFocus={!danger} onClick={() => resolveConfirm(true)}>
              {current.confirmLabel || '确认'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
