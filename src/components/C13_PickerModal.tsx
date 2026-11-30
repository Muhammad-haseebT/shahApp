import { Icon } from './Icon';

export interface PickerOption {
  value: string;
  label: string;
  subtitle?: string;
}

interface PickerModalProps {
  open: boolean;
  title: string;
  options: PickerOption[];
  selectedValue?: string;
  onSelect: (option: PickerOption) => void;
  onClose: () => void;
}

export function C13_PickerModal({
  open,
  title,
  options,
  selectedValue,
  onSelect,
  onClose,
}: PickerModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40">
      <div className="w-full max-w-[430px] bg-surface rounded-t-3xl p-5 max-h-[75dvh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
          <h3 className="text-[18px] font-semibold text-deep">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close picker"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-deep"
          >
            <span className="w-8 h-8 rounded-full bg-soft flex items-center justify-center">
              <Icon name="close" size={16} className="text-deep" />
            </span>
          </button>
        </div>

        <div className="mt-3 overflow-y-auto flex flex-col gap-2">
          {options.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">No options available.</p>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === selectedValue;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onSelect(opt);
                    onClose();
                  }}
                  className={`w-full text-left px-4 py-3 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-soft border-primary text-deep'
                      : 'bg-app-bg border-border-subtle text-ink'
                  }`}
                >
                  <p className="text-[14px] font-semibold">{opt.label}</p>
                  {opt.subtitle && <p className="text-[12px] text-muted mt-0.5">{opt.subtitle}</p>}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
