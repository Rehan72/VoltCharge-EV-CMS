import React, { useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock3,
} from 'lucide-react';
import { cn } from '@/lib/cn';

export type PickerType = 'date' | 'datetime-local' | 'time';

export interface DateTimePickerProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  type: PickerType;
  label?: string;
  error?: string;
}

type MonthView = {
  year: number;
  month: number;
};

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function toDateValue(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDateValue(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return undefined;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function parseTimeValue(value: string, type: PickerType) {
  const time = type === 'time' ? value : value.split('T')[1] || '';
  const match = /^(\d{2}):(\d{2})/.exec(time);
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : { hour: 0, minute: 0 };
}

function formatDateValue(value: string) {
  const parts = parseDateValue(value);
  if (!parts) return '';
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parts.year, parts.month, parts.day)));
}

function monthLabel({ year, month }: MonthView) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month, 1));
}

export const DateTimePicker = React.forwardRef<HTMLInputElement, DateTimePickerProps>(
  (
    {
      className,
      label,
      error,
      id,
      name,
      type,
      value,
      defaultValue,
      onChange,
      onInvalid,
      min: minProp,
      max: maxProp,
      step,
      disabled,
      readOnly,
      required,
      placeholder,
      'aria-label': ariaLabel,
      'aria-describedby': ariaDescribedBy,
      title,
      ...nativeProps
    },
    forwardedRef
  ) => {
    const generatedId = useId();
    const min = minProp == null ? '' : String(minProp);
    const max = maxProp == null ? '' : String(maxProp);
    const fieldId = id || name || `date-time-${generatedId}`;
    const dialogId = `${fieldId}-picker`;
    const labelId = `${fieldId}-label`;
    const errorId = `${fieldId}-error`;
    const controlled = value !== undefined;
    const initialValue = String(value ?? defaultValue ?? '');
    const [internalValue, setInternalValue] = useState(initialValue);
    const currentValue = controlled ? String(value ?? '') : internalValue;
    const [open, setOpen] = useState(false);
    const [viewMonth, setViewMonth] = useState<MonthView>(() => {
      const selectedDate = parseDateValue(currentValue);
      const date = selectedDate
        ? new Date(selectedDate.year, selectedDate.month, 1)
        : new Date();
      return { year: date.getFullYear(), month: date.getMonth() };
    });
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const nativeInputRef = useRef<HTMLInputElement>(null);

    useImperativeHandle(forwardedRef, () => nativeInputRef.current!, []);

    useEffect(() => {
      if (!open) return;
      const closeOnOutsideClick = (event: PointerEvent) => {
        if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
          setOpen(false);
        }
      };
      const closeOnEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          setOpen(false);
          triggerRef.current?.focus();
        }
      };
      document.addEventListener('pointerdown', closeOnOutsideClick);
      document.addEventListener('keydown', closeOnEscape);
      return () => {
        document.removeEventListener('pointerdown', closeOnOutsideClick);
        document.removeEventListener('keydown', closeOnEscape);
      };
    }, [open]);

    const updateValue = (nextValue: string) => {
      if (disabled || readOnly || nextValue === currentValue) return;
      if (type === 'date' && nextValue) {
        if (min && nextValue < min.slice(0, 10)) return;
        if (max && nextValue > max.slice(0, 10)) return;
      }
      if (type === 'time' && nextValue) {
        if (min && nextValue < min.slice(0, 5)) return;
        if (max && nextValue > max.slice(0, 5)) return;
      }
      if (type === 'datetime-local' && nextValue) {
        if (min && nextValue < min.slice(0, 16)) return;
        if (max && nextValue > max.slice(0, 16)) return;
      }

      if (!controlled) setInternalValue(nextValue);
      const input = nativeInputRef.current;
      if (!input) return;

      const valueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )?.set;
      if (valueSetter) valueSetter.call(input, nextValue);
      else input.value = nextValue;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const openPicker = () => {
      if (disabled || readOnly) return;
      const selectedDate = parseDateValue(currentValue);
      const date = selectedDate
        ? new Date(selectedDate.year, selectedDate.month, 1)
        : new Date();
      setViewMonth({ year: date.getFullYear(), month: date.getMonth() });
      setOpen((isOpen) => !isOpen);
    };

    const changeMonth = (amount: number) => {
      const date = new Date(viewMonth.year, viewMonth.month + amount, 1);
      setViewMonth({ year: date.getFullYear(), month: date.getMonth() });
    };

    const selectedDate = currentValue.slice(0, 10);
    const selectedTime = parseTimeValue(currentValue, type);
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const firstWeekday = new Date(viewMonth.year, viewMonth.month, 1).getDay();
    const calendarCells = Array.from({ length: 42 }, (_, index) => {
      const day = index - firstWeekday + 1;
      return day > 0 && day <= daysInMonth ? day : null;
    });
    const todayValue = toDateValue(new Date());
    const displayedValue =
      type === 'time'
        ? currentValue || ''
        : selectedDate
          ? `${formatDateValue(selectedDate)}${type === 'datetime-local' ? ` · ${pad(selectedTime.hour)}:${pad(selectedTime.minute)}` : ''}`
          : '';
    const fieldPlaceholder =
      placeholder ||
      (type === 'date'
        ? 'Select date'
        : type === 'time'
          ? 'Select time'
          : 'Select date and time');
    const minuteStep =
      step && step !== 'any' ? Math.max(1, Math.floor(Number(step) / 60)) : 1;

    const isDateDisabled = (dateValue: string) =>
      Boolean(
        (min && dateValue < min.slice(0, 10)) ||
          (max && dateValue > max.slice(0, 10))
      );

    const selectDate = (dateValue: string) => {
      if (type === 'date') {
        updateValue(dateValue);
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      const currentTime = `${pad(selectedTime.hour)}:${pad(selectedTime.minute)}`;
      const lowerTime = min?.startsWith(dateValue) ? min.slice(11, 16) : undefined;
      const upperTime = max?.startsWith(dateValue) ? max.slice(11, 16) : undefined;
      const boundedTime =
        lowerTime && currentTime < lowerTime
          ? lowerTime
          : upperTime && currentTime > upperTime
            ? upperTime
            : currentTime;
      updateValue(`${dateValue}T${boundedTime || '00:00'}`);
    };

    const setTime = (hour: number, minute: number) => {
      const nextTime = `${pad(hour)}:${pad(minute)}`;
      if (type === 'time') {
        updateValue(nextTime);
        return;
      }
      const dateValue = selectedDate || todayValue;
      updateValue(`${dateValue}T${nextTime}`);
    };

    const adjustHour = (amount: number) => {
      setTime(Math.max(0, Math.min(23, selectedTime.hour + amount)), selectedTime.minute);
    };

    const adjustMinute = (amount: number) => {
      const totalMinutes = Math.max(
        0,
        Math.min(23 * 60 + 59, selectedTime.hour * 60 + selectedTime.minute + amount)
      );
      setTime(Math.floor(totalMinutes / 60), totalMinutes % 60);
    };

    const closePicker = () => {
      setOpen(false);
      triggerRef.current?.focus();
    };

    const isDatePicker = type !== 'time';
    const PickerIcon = isDatePicker ? CalendarDays : Clock3;

    return (
      <div ref={rootRef} className="relative min-w-0 space-y-1.5">
        {label && (
          <label
            id={labelId}
            htmlFor={fieldId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <button
          ref={triggerRef}
          id={fieldId}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? dialogId : undefined}
          aria-labelledby={label ? labelId : undefined}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy || (error ? errorId : undefined)}
          aria-invalid={Boolean(error)}
          aria-required={required}
          disabled={disabled}
          title={title}
          onClick={openPicker}
          className={cn(
            'flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-left text-sm text-[var(--text-primary)] shadow-sm transition-colors hover:border-[var(--border-strong)] focus-visible:border-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/20 disabled:cursor-not-allowed disabled:opacity-50',
            open && 'border-teal-500 ring-2 ring-teal-500/20',
            error && 'border-rose-500 focus-visible:border-rose-500 focus-visible:ring-rose-500/20',
            className
          )}
        >
          <span className={cn('truncate', !displayedValue && 'text-[var(--text-muted)]')}>
            {displayedValue || fieldPlaceholder}
          </span>
          <PickerIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        </button>
        <input
          {...nativeProps}
          id={`${fieldId}-value`}
          ref={nativeInputRef}
          name={name}
          type={type}
          value={currentValue}
          onChange={onChange}
          onInvalid={(event) => {
            onInvalid?.(event);
            event.preventDefault();
            triggerRef.current?.focus();
          }}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          readOnly
          required={required}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />
        {open && (
          <div
            id={dialogId}
            role="dialog"
            aria-label={label ? `${label} picker` : 'Date and time picker'}
            className={cn(
              'absolute left-0 top-full z-[70] mt-1 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-xl',
              isDatePicker ? 'w-64' : 'w-60'
            )}
          >
            {isDatePicker && (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => changeMonth(-1)}
                    className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  </button>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {monthLabel(viewMonth)}
                  </p>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => changeMonth(1)}
                    className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <ChevronRight aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-[var(--text-muted)]">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                    <span key={day} className="py-1">{day}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-0.5">
                  {calendarCells.map((day, index) => {
                    if (!day) return <span key={`empty-${index}`} className="h-8" />;
                    const dateValue = `${viewMonth.year}-${pad(viewMonth.month + 1)}-${pad(day)}`;
                    const isSelected = dateValue === selectedDate;
                    const isToday = dateValue === todayValue;
                    return (
                      <button
                        key={dateValue}
                        type="button"
                        aria-label={formatDateValue(dateValue)}
                        aria-pressed={isSelected}
                        disabled={isDateDisabled(dateValue)}
                        onClick={() => selectDate(dateValue)}
                        className={cn(
                          'h-8 rounded-lg text-xs font-medium tabular-nums transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-30',
                          isSelected
                            ? 'bg-teal-600 text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400'
                            : 'text-[var(--text-secondary)]',
                          isToday && !isSelected && 'ring-1 ring-teal-600 text-teal-700 dark:text-teal-300'
                        )}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {(type === 'datetime-local' || type === 'time') && (
              <div className={cn(isDatePicker && 'mt-3 border-t border-[var(--border-subtle)] pt-3')}>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Time
                </div>
                <div className="flex items-center justify-center gap-3">
                  <div className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      aria-label="Increase hour"
                      onClick={() => adjustHour(1)}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronUp aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <span className="min-w-12 rounded-md bg-[var(--bg-elevated)] px-2 py-1 font-mono text-lg tabular-nums text-[var(--text-primary)]">
                      {pad(selectedTime.hour)}
                    </span>
                    <button
                      type="button"
                      aria-label="Decrease hour"
                      onClick={() => adjustHour(-1)}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronDown aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="pb-1 font-mono text-xl text-[var(--text-muted)]">:</span>
                  <div className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      aria-label="Increase minute"
                      onClick={() => adjustMinute(minuteStep)}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronUp aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <span className="min-w-12 rounded-md bg-[var(--bg-elevated)] px-2 py-1 font-mono text-lg tabular-nums text-[var(--text-primary)]">
                      {pad(selectedTime.minute)}
                    </span>
                    <button
                      type="button"
                      aria-label="Decrease minute"
                      onClick={() => adjustMinute(-minuteStep)}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronDown aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="ml-1 text-[10px] text-[var(--text-muted)]">24-hour</span>
                </div>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
              {!required && (
                <button
                  type="button"
                  onClick={() => updateValue('')}
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  Clear
                </button>
              )}
              {isDatePicker && (
                <button
                  type="button"
                  onClick={() => selectDate(todayValue)}
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-teal-700 hover:bg-[var(--accent-teal-soft)] dark:text-teal-300"
                >
                  Today
                </button>
              )}
              {!isDatePicker && <span />}
              <button
                type="button"
                onClick={closePicker}
                className="rounded-md bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
              >
                Done
              </button>
            </div>
          </div>
        )}
        {error && <p id={errorId} role="alert" className="text-xs text-rose-500">{error}</p>}
      </div>
    );
  }
);

DateTimePicker.displayName = 'DateTimePicker';
