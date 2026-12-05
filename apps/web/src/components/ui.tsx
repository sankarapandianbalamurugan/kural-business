import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

export function Card({
  children,
  tone = "surface",
  className,
}: {
  children: ReactNode;
  tone?: "surface" | "primary" | "sage";
  className?: string;
}) {
  return (
    <section
      className={`card card--${tone}${className ? ` ${className}` : ""}`}
    >
      {children}
    </section>
  );
}

export function Button({
  primary,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      {...props}
      type={type}
      className={`button ${primary ? "primary" : ""} ${className}`}
    />
  );
}

export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      {label}
      <input {...props} />
    </label>
  );
}

export function Dialog({
  title,
  closeLabel,
  children,
  onClose,
  sheet = false,
  dismissible = true,
}: {
  title: string;
  closeLabel: string;
  children: ReactNode;
  onClose(): void;
  sheet?: boolean;
  dismissible?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className={sheet ? "sheet" : undefined}
      onClose={onClose}
      onCancel={(event) => {
        if (!dismissible) event.preventDefault();
      }}
    >
      <div className="dialog-header">
        <h2>{title}</h2>
        <Button
          aria-label={closeLabel}
          disabled={!dismissible}
          onClick={() =>
            typeof dialog.current?.close === "function"
              ? dialog.current.close()
              : onClose()
          }
        >
          ×
        </Button>
      </div>
      {children}
    </dialog>
  );
}

export function SegmentedTabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange(value: T): void;
}) {
  return (
    <div className="catalog-tabs segment-tabs" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          primary={value === option.value}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count === undefined ? "" : ` (${option.count})`}
        </Button>
      ))}
    </div>
  );
}

export function StickyActionFooter({ children }: { children: ReactNode }) {
  return <footer className="sticky-action-footer">{children}</footer>;
}
