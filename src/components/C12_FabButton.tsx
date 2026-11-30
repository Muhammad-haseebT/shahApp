import { Icon } from './Icon';

interface FabButtonProps {
  onClick: () => void;
  ariaLabel?: string;
}

export function C12_FabButton({ onClick, ariaLabel = 'Add new record' }: FabButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="fixed bottom-[88px] right-5 sm:right-[calc(50%-195px)] w-14 h-14 rounded-full bg-primary text-white shadow-fab flex items-center justify-center z-20 active:scale-95 transition-transform"
    >
      <Icon name="add" size={24} className="text-white" />
    </button>
  );
}
