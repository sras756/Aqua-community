import React, {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useAnimatedPresence } from './Transition';

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

function extractText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function parseOptions(children: React.ReactNode): SelectOptionItem[] {
  const items: SelectOptionItem[] = [];

  const walk = (nodes: React.ReactNode, currentGroup?: string) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return;
      if (child.type === 'option') {
        const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement>;
        const label = extractText(props.children).trim();
        const value = props.value !== undefined ? String(props.value) : label;
        items.push({
          value,
          label: label || value,
          disabled: Boolean(props.disabled),
          group: currentGroup,
        });
      } else if (child.type === 'optgroup') {
        const props = child.props as React.OptgroupHTMLAttributes<HTMLOptGroupElement>;
        walk(props.children, props.label);
      } else if ((child.props as { children?: React.ReactNode })?.children) {
        walk((child.props as { children?: React.ReactNode }).children, currentGroup);
      }
    });
  };

  walk(children);
  return items;
}

export interface AnimatedSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children' | 'multiple'> {
  children?: React.ReactNode;
  options?: SelectOptionItem[];
  menuClassName?: string;
}

/**
 * Drop-in replacement for native <select> featuring smooth Tailwind CSS entrance and exit
 * transitions, full keyboard navigation, and portal positioning to prevent overflow clipping.
 */
export function Select({
  value,
  defaultValue,
  onChange,
  children,
  options: explicitOptions,
  className = '',
  menuClassName = '',
  disabled = false,
  required = false,
  id,
  name,
  title,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: AnimatedSelectProps) {
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const options = useMemo(
    () => explicitOptions ?? parseOptions(children),
    [explicitOptions, children],
  );

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return options[0]?.value ?? '';
  });

  const currentValue = isControlled ? String(value) : internalValue;
  const selectedOption =
    options.find((opt) => opt.value === currentValue) ?? options[0] ?? null;

  const [open, setOpen] = useState(false);
  const { mounted, visible } = useAnimatedPresence(open, 180);
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
    maxHeight: number;
  }>({
    top: 0,
    left: 0,
    width: 180,
    openUp: false,
    maxHeight: 240,
  });

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(272, openUp ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 148);
    const clampedLeft = Math.max(8, Math.min(rect.left, vw - width - 8));

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: clampedLeft,
      width,
      openUp,
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = Math.max(
      0,
      options.findIndex((opt) => opt.value === currentValue && !opt.disabled),
    );
    setActiveIndex(idx);

    const onScrollOrResize = () => updatePosition();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, options, currentValue, updatePosition]);

  const commitValue = (nextVal: string) => {
    if (!isControlled) setInternalValue(nextVal);
    if (onChange) {
      const syntheticEvent = {
        target: { value: nextVal, name: name || '', id: id || '' },
        currentTarget: { value: nextVal, name: name || '', id: id || '' },
      } as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const moveFocus = (delta: number) => {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let step = 0; step < options.length; step++) {
      next = (next + delta + options.length) % options.length;
      if (!options[next]?.disabled) {
        setActiveIndex(next);
        break;
      }
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveFocus(e.key === 'ArrowDown' ? 1 : -1);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (options[activeIndex] && !options[activeIndex].disabled) {
        commitValue(options[activeIndex].value);
      }
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      const firstEnabled = options.findIndex((o) => !o.disabled);
      if (firstEnabled >= 0) setActiveIndex(firstEnabled);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
    }
  };

  // Strip native select-only sizing assumptions while preserving all layout/border/text classes passed by callers
  const triggerClasses = `inline-flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
    className ||
    'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
  }`;

  const renderGroups = () => {
    let lastGroup: string | undefined;
    return options.map((opt, idx) => {
      const showGroupHeader = opt.group && opt.group !== lastGroup;
      lastGroup = opt.group;
      const isSelected = opt.value === currentValue;
      const isActive = idx === activeIndex;

      return (
        <React.Fragment key={`${opt.value}-${idx}`}>
          {showGroupHeader && (
            <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {opt.group}
            </div>
          )}
          <button
            type="button"
            role="option"
            aria-selected={isSelected}
            disabled={opt.disabled}
            onMouseEnter={() => !opt.disabled && setActiveIndex(idx)}
            onClick={() => !opt.disabled && commitValue(opt.value)}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs sm:text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              isSelected
                ? 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="truncate">{opt.label}</span>
            {isSelected && (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
          </button>
        </React.Fragment>
      );
    });
  };

  return (
    <>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={currentValue}
          onChange={() => {}}
          className="sr-only pointer-events-none"
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        title={title}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={mounted ? listboxId : undefined}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleTriggerKeyDown}
        className={triggerClasses}
      >
        <span className="truncate">{selectedOption?.label ?? 'Select...'}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-200 ease-out ${
            open ? 'rotate-180' : 'rotate-0'
          }`}
        />
      </button>

      {mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || 'Options'}
            style={{
              position: 'fixed',
              left: coords.left,
              top: coords.top,
              minWidth: coords.width,
              maxWidth: 'calc(100vw - 16px)',
              transform: coords.openUp ? 'translateY(-100%)' : undefined,
            }}
            className={`z-[75] ${menuClassName}`}
          >
            <div
              style={{ maxHeight: coords.maxHeight }}
              className={`overflow-y-auto rounded-xl border border-slate-200/95 bg-white/95 p-1 shadow-xl ring-1 ring-slate-950/5 backdrop-blur-md transition-all duration-200 ease-out dark:border-slate-700/90 dark:bg-[#0d1420]/95 dark:ring-white/10 ${
                coords.openUp ? 'origin-bottom' : 'origin-top'
              } ${
                visible
                  ? 'translate-y-0 scale-100 opacity-100'
                  : coords.openUp
                    ? 'translate-y-1.5 scale-95 opacity-0 pointer-events-none'
                    : '-translate-y-1.5 scale-95 opacity-0 pointer-events-none'
              }`}
            >
              {options.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-400">No options</div>
              ) : (
                renderGroups()
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
