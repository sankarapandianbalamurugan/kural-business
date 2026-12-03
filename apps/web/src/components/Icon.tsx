import type { ReactNode } from "react";

const icons: Record<
  "home" | "parties" | "bills" | "items" | "more" | "sale",
  ReactNode
> = {
  home: <path d="m3 10 9-7 9 7v10H3z M9 20v-7h6v7" />,
  parties: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M2 21v-3a7 7 0 0 1 14 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5v2" />
    </>
  ),
  bills: <path d="M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h8" />,
  items: <path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  sale: <path d="M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h5" />,
};

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
      {icons[name]}
    </svg>
  );
}
