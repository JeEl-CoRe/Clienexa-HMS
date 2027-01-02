"use client";

import * as React from "react";
import { Check, ChevronDown, Pill, Stethoscope, UserCheck } from "lucide-react";

export type StaffRoleOptionValue = "DOCTOR" | "RECEPTIONIST" | "PHARMACY";

interface StaffRoleOption {
  value: StaffRoleOptionValue;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const OPTIONS: readonly StaffRoleOption[] = [
  {
    value: "DOCTOR",
    label: "Doctor",
    sublabel: "Consultations, reports & prescriptions",
    icon: Stethoscope,
  },
  {
    value: "RECEPTIONIST",
    label: "Receptionist",
    sublabel: "Appointments, bed booking & billing",
    icon: UserCheck,
  },
  {
    value: "PHARMACY",
    label: "Pharmacy",
    sublabel: "Prescriptions queue & dispensing",
    icon: Pill,
  },
];

interface StaffRoleSelectProps {
  id?: string;
  value: StaffRoleOptionValue;
  onChange: (value: StaffRoleOptionValue) => void;
  className?: string;
  showSublabels?: boolean;
}

export function StaffRoleSelect({
  id,
  value,
  onChange,
  className = "",
  showSublabels = false,
}: StaffRoleSelectProps): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  const selected =
    OPTIONS.find((opt) => opt.value === value) ?? OPTIONS[0];
  const SelectedIcon = selected.icon;

  React.useEffect(() => {
    function handleOutsideClick(event: MouseEvent): void {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex h-10 w-full items-center justify-between gap-2 rounded-full border bg-white/75 px-3.5 text-sm font-bold text-[#0F172A] shadow-xs backdrop-blur-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00685F]/40 ${
          open
            ? "border-[#00685F]/60 ring-2 ring-[#00685F]/15"
            : "border-[#CBD5E1]/90 hover:border-[#00685F]/45 hover:bg-white/90"
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          <SelectedIcon className="size-4 shrink-0 text-[#00685F]" />
          <span>{selected.label}</span>
        </span>
        <ChevronDown
          className={`size-4 shrink-0 text-[#475569] transition-transform duration-150 ${
            open ? "rotate-180 text-[#00685F]" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-labelledby={id}
          className="absolute left-0 z-50 mt-1.5 w-full min-w-[210px] overflow-hidden rounded-2xl border border-[#CBD5E1]/90 bg-white/95 p-1.5 shadow-lg shadow-[#00685F]/10 backdrop-blur-xl"
        >
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "bg-[#E6F4F1] text-[#003732]"
                      : "text-[#0F172A] hover:bg-slate-100/90"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex size-7 shrink-0 items-center justify-center rounded-lg border ${
                        isSelected
                          ? "border-[#00685F]/25 bg-white text-[#00685F]"
                          : "border-slate-200 bg-slate-50 text-[#475569]"
                      }`}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold leading-tight">
                        {opt.label}
                      </span>
                      {showSublabels && (
                        <span className="block truncate text-[10px] font-medium text-[#64748B]">
                          {opt.sublabel}
                        </span>
                      )}
                    </span>
                  </span>
                  {isSelected && (
                    <Check
                      className="size-4 shrink-0 text-[#00685F]"
                      strokeWidth={2.5}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
