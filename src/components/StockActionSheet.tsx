import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';

interface StockActionSheetProps {
  open: boolean;
  onClose: () => void;
  productId?: string;
}

export function StockActionSheet({ open, onClose, productId }: StockActionSheetProps) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Stock actions"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] bg-surface rounded-t-3xl p-4 pb-8 flex flex-col gap-2 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-2 border-b border-soft">
          <h3 className="text-[16px] font-bold text-deep">Add or adjust stock</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-muted"
          >
            ✕
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate(`/purchases/new${qs}`);
          }}
          className="w-full min-h-[52px] px-4 rounded-2xl bg-soft/70 hover:bg-soft flex items-center gap-3 text-left"
        >
          <Icon name="purchase" size={20} className="text-primary shrink-0" />
          <div>
            <p className="text-[14px] font-semibold text-ink">Purchase from supplier</p>
            <p className="text-[12px] text-muted">Record a supplier purchase bill</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate(`/stock/entry${qs}`);
          }}
          className="w-full min-h-[52px] px-4 rounded-2xl bg-soft/70 hover:bg-soft flex items-center gap-3 text-left"
        >
          <Icon name="stock" size={20} className="text-primary shrink-0" />
          <div>
            <p className="text-[14px] font-semibold text-ink">Adjust stock</p>
            <p className="text-[12px] text-muted">Opening stock, correction, or damage</p>
          </div>
        </button>
      </div>
    </div>
  );
}
