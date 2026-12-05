import type { ReactNode } from "react";

const icons: Record<
  | "home"
  | "parties"
  | "bills"
  | "items"
  | "more"
  | "options"
  | "filter"
  | "calendar"
  | "import"
  | "sale"
  | "plus"
  | "chevron"
  | "mic"
  | "incoming"
  | "outgoing"
  | "cart"
  | "wallet"
  | "share"
  | "back"
  | "export"
  | "trash",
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
  options: <path d="M12 5h.01M12 12h.01M12 19h.01" strokeWidth="3" />,
  filter: <path d="M3 6h18M6 12h12M10 18h4" />,
  calendar: <path d="M7 3v4m10-4v4M4 9h16M4 5h16v16H4z" />,
  import: <path d="M12 15V3m-4 4 4-4 4 4M4 16v5h16v-5" />,
  incoming: <path d="m19 5-14 14m0-9v9h9" />,
  outgoing: <path d="M5 19 19 5m-9 0h9v9" />,
  cart: <path d="M2 4h3l3 12h11l3-8H6m3 12h.1m9 0h.1" />,
  wallet: (
    <path d="M20 8H5a2 2 0 0 1 0-4h12m3 4v12H5a2 2 0 0 1-2-2V6m17 5h-6v5h6m-4-2.5h.1" />
  ),
  share: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="m8 11 8-5m-8 7 8 5" />
    </>
  ),
  back: <path d="m12 5-7 7 7 7M5 12h14" />,
  export: <path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5" />,
  trash: <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  mic: (
    <path d="M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3" />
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
