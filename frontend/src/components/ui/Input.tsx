import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { DateTimePicker, type PickerType } from '@/components/ui/DateTimePicker';

function isDateTimePickerType(type: React.HTMLInputTypeAttribute | undefined): type is PickerType {
  return type === 'date' || type === 'datetime-local' || type === 'time';
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id || props.name;
    if (isDateTimePickerType(props.type)) {
      return (
        <DateTimePicker
          {...props}
          id={inputId}
          label={label}
          error={error}
          className={className}
          type={props.type}
          ref={ref}
        />
      );
    }

    const isFileInput = props.type === 'file';

    return (
      <div className="space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          className={cn(
            'h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:opacity-50',
            isFileInput &&
              'h-auto min-h-9 cursor-pointer py-1 file:mr-3 file:h-7 file:cursor-pointer file:rounded-md file:border-0 file:bg-[var(--bg-elevated)] file:px-3 file:py-1 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--accent-teal-soft)]',
            error && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
            className
          )}
          {...props}
        />
        {error && <p className="text-xs text-rose-500">{error}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

type SelectChildProps = {
  children?: React.ReactNode;
  value?: string | number;
  label?: string;
  disabled?: boolean;
};

type SelectOption = {
  value: string;
  label: React.ReactNode;
  text: string;
  disabled: boolean;
  groupLabel?: string;
};

type SelectTooltip = {
  text: string;
  left: number;
  top: number;
  maxWidth: number;
};

function getOptionText(children: React.ReactNode): string {
  let text = '';
  React.Children.forEach(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number') text += child;
  });
  return text;
}

function getSelectOptions(children: React.ReactNode, groupLabel?: string): SelectOption[] {
  const options: SelectOption[] = [];

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const element = child as React.ReactElement<SelectChildProps>;

    if (element.type === React.Fragment) {
      options.push(...getSelectOptions(element.props.children, groupLabel));
      return;
    }

    if (element.type === 'optgroup') {
      options.push(...getSelectOptions(element.props.children, element.props.label));
      return;
    }

    if (element.type !== 'option') return;

    const text = element.props.label || getOptionText(element.props.children);
    options.push({
      value: String(element.props.value ?? text),
      label: element.props.children ?? text,
      text,
      disabled: Boolean(element.props.disabled),
      groupLabel,
    });
  });

  return options;
}

function findEnabledOption(options: SelectOption[], start: number, direction: 1 | -1) {
  for (let index = start; index >= 0 && index < options.length; index += direction) {
    if (!options[index].disabled) return index;
  }
  return -1;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      label,
      error,
      id,
      children,
      value,
      defaultValue,
      onChange,
      onInvalid,
      disabled,
      required,
      name,
      title,
      'aria-label': ariaLabel,
      'aria-describedby': ariaDescribedBy,
      ...nativeProps
    },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id || name || `select-${generatedId}`;
    const triggerId = `${selectId}-trigger`;
    const listboxId = `${selectId}-listbox`;
    const labelId = `${selectId}-label`;
    const errorId = `${selectId}-error`;
    const options = getSelectOptions(children);
    const isControlled = value !== undefined;
    const initialValue =
      value !== undefined
        ? String(Array.isArray(value) ? value[0] ?? '' : value)
        : defaultValue !== undefined
          ? String(Array.isArray(defaultValue) ? defaultValue[0] ?? '' : defaultValue)
          : options[0]?.value ?? '';
    const [uncontrolledValue, setUncontrolledValue] = useState(initialValue);
    const selectedValue = isControlled
      ? String(Array.isArray(value) ? value[0] ?? '' : value)
      : uncontrolledValue;
    const selectedIndex = options.findIndex((option) => option.value === selectedValue);
    const selectedOption = options[selectedIndex];
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [tooltip, setTooltip] = useState<SelectTooltip | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const listboxRef = useRef<HTMLDivElement>(null);
    const nativeSelectRef = useRef<HTMLSelectElement>(null);

    React.useImperativeHandle(ref, () => nativeSelectRef.current!, []);

    useEffect(() => {
      if (!open) return;
      const closeOnOutsideClick = (event: PointerEvent) => {
        if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
          setOpen(false);
        }
      };
      document.addEventListener('pointerdown', closeOnOutsideClick);
      return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
    }, [open]);

    useEffect(() => {
      if (!open) setTooltip(null);
    }, [open]);

    useEffect(() => {
      if (!open || activeIndex < 0) return;
      listboxRef.current
        ?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    }, [activeIndex, open]);

    const openListbox = () => {
      if (disabled) return;
      const startIndex =
        selectedIndex >= 0 && !options[selectedIndex].disabled
          ? selectedIndex
          : findEnabledOption(options, 0, 1);
      setActiveIndex(startIndex);
      setOpen(true);
    };

    const chooseOption = (option: SelectOption) => {
      if (disabled || option.disabled) return;
      if (option.value !== selectedValue) {
        if (!isControlled) setUncontrolledValue(option.value);
        const nativeSelect = nativeSelectRef.current;
        if (nativeSelect) {
          const valueSetter = Object.getOwnPropertyDescriptor(
            HTMLSelectElement.prototype,
            'value'
          )?.set;
          if (valueSetter) valueSetter.call(nativeSelect, option.value);
          else nativeSelect.value = option.value;
          nativeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      setOpen(false);
      triggerRef.current?.focus();
    };

    const showTooltip = (event: React.MouseEvent<HTMLElement>, text: string) => {
      if (!text) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const maxWidth = Math.min(288, window.innerWidth - 24);
      const maxLeft = Math.max(12, window.innerWidth - maxWidth - 12);
      const rightPosition = rect.right + 8;
      const leftPosition = rect.left - maxWidth - 8;
      const left =
        rightPosition <= maxLeft
          ? rightPosition
          : leftPosition >= 12
            ? leftPosition
            : maxLeft;
      const top = Math.max(
        8,
        Math.min(rect.top + rect.height / 2 - 64, window.innerHeight - 136)
      );
      setTooltip({ text, left, top, maxWidth });
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === 'Escape') {
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        return;
      }
      if (event.key === 'Tab') {
        setOpen(false);
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        if (!open) openListbox();
        else {
          const start = activeIndex < 0 ? selectedIndex : activeIndex + direction;
          setActiveIndex(findEnabledOption(options, Math.max(0, start), direction));
        }
        return;
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        const direction = event.key === 'Home' ? 1 : -1;
        const start = event.key === 'Home' ? 0 : options.length - 1;
        setOpen(true);
        setActiveIndex(findEnabledOption(options, start, direction));
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (open && activeIndex >= 0) chooseOption(options[activeIndex]);
        else if (!open) openListbox();
      }
    };

    return (
      <div ref={rootRef} className="relative min-w-0 space-y-1.5">
        {label && (
          <label
            id={labelId}
            htmlFor={triggerId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={
            open && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
          }
          aria-labelledby={label ? labelId : undefined}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy || (error ? errorId : undefined)}
          aria-invalid={Boolean(error)}
          aria-required={required}
          disabled={disabled}
          title={title}
          onMouseEnter={(event) => {
            if (!open) showTooltip(event, selectedOption?.text ?? '');
          }}
          onMouseLeave={() => setTooltip(null)}
          onClick={() => {
            setTooltip(null);
            if (open) setOpen(false);
            else openListbox();
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            'flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-left text-sm text-[var(--text-primary)] shadow-sm transition-colors hover:border-[var(--border-strong)] focus-visible:border-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/20 disabled:cursor-not-allowed disabled:opacity-50',
            open && 'border-teal-500 ring-2 ring-teal-500/20',
            error && 'border-rose-500 focus-visible:border-rose-500 focus-visible:ring-rose-500/20',
            className
          )}
        >
          <span className="truncate">
            {selectedOption?.label ?? (selectedValue || 'Select an option')}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform',
              open && 'rotate-180'
            )}
          />
        </button>
        <select
          {...nativeProps}
          id={selectId}
          ref={nativeSelectRef}
          name={name}
          value={selectedValue}
          onChange={onChange}
          onInvalid={(event) => {
            onInvalid?.(event);
            event.preventDefault();
            triggerRef.current?.focus();
          }}
          disabled={disabled}
          required={required}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        >
          {children}
        </select>
        {open && (
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-labelledby={label ? labelId : undefined}
            className="absolute left-0 right-0 top-full z-[70] mt-1 max-h-64 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-xl"
          >
            {options.map((option, index) => {
              const previousOption = options[index - 1];
              const showGroupLabel =
                option.groupLabel && option.groupLabel !== previousOption?.groupLabel;
              return (
                <React.Fragment key={`${option.value}-${index}`}>
                  {showGroupLabel && (
                    <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      {option.groupLabel}
                    </p>
                  )}
                  <div
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={option.value === selectedValue}
                    aria-disabled={option.disabled}
                    data-option-index={index}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={(event) => {
                      if (option.disabled) return;
                      setActiveIndex(index);
                      showTooltip(event, option.text);
                    }}
                    onMouseLeave={() => setTooltip(null)}
                    onClick={() => chooseOption(option)}
                    className={cn(
                      'flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-[var(--text-secondary)] transition-colors',
                      activeIndex === index && 'bg-[var(--bg-elevated)] text-[var(--text-primary)]',
                      option.value === selectedValue &&
                        'font-medium text-[var(--accent-teal-text)]',
                      option.disabled && 'cursor-not-allowed opacity-50'
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    {option.value === selectedValue && (
                      <Check
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-300"
                      />
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}
        {tooltip &&
          createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-[100] max-h-32 overflow-y-auto break-words rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs leading-5 text-[var(--text-primary)] shadow-xl ring-1 ring-black/5 dark:ring-white/10"
              style={{ left: tooltip.left, top: tooltip.top, maxWidth: tooltip.maxWidth }}
            >
              {tooltip.text}
            </div>,
            document.body
          )}
        {error && <p id={errorId} role="alert" className="text-xs text-rose-500">{error}</p>}
      </div>
    );
  }
);
Select.displayName = 'Select';
