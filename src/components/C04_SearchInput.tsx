import { Icon } from './Icon';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function C04_SearchInput({
  value,
  onChange,
  placeholder = 'Search records...',
}: SearchInputProps) {
  return (
    <div className="relative flex items-center bg-soft rounded-xl h-[44px] overflow-hidden">
      <div className="w-1 h-full bg-primary shrink-0" />
      <Icon name="search" size={16} className="text-muted ml-3 shrink-0" />
      <input
        type="search"
        inputMode="search"
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-full bg-transparent px-3 text-sm text-ink placeholder:text-muted focus:outline-none"
      />
    </div>
  );
}
