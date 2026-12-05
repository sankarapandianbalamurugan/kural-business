import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function IconSelect({
  label,
  icon,
  active,
  value,
  onChange,
  children,
}: {
  label: string;
  icon: "calendar" | "filter";
  active: boolean;
  value: string;
  onChange(value: string): void;
  children: ReactNode;
}) {
  return (
    <label className="button icon-select" data-active={active} title={label}>
      <Icon name={icon} />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}
