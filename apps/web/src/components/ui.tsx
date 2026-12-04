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
    <section className={`card card--${tone}${className ? ` ${className}` : ""}`}>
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
}: {
  title: string;
  closeLabel: string;
  children: ReactNode;
  onClose(): void;
  sheet?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className={sheet ? "sheet" : undefined}
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2>{title}</h2>
        <Button aria-label={closeLabel} onClick={() => dialog.current?.close()}>
          ×
        </Button>
      </div>
      {children}
    </dialog>
  );
}
