import { useLocale } from "../i18n/locale";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "./Icon";
import { Card } from "./ui";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ComponentProps<typeof Icon>["name"];
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card className="workspace-empty">
      <span className="reference-menu-icon">
        <Icon name={icon} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </Card>
  );
}

const content = {
  bills: [
    "bills",
    "No bills yet",
    "சிட்டைகள் இல்லை",
    "Sales, purchases and payments will appear here.",
    "விற்பனை, கொள்முதல் மற்றும் பணப் பதிவுகள் இங்கே தோன்றும்.",
  ],
  customers: [
    "parties",
    "No customers yet",
    "வாடிக்கையாளர்கள் இல்லை",
    "Add a customer to track sales and payments.",
    "விற்பனை மற்றும் வசூலைக் கண்காணிக்க வாடிக்கையாளரைச் சேர்க்கவும்.",
  ],
  suppliers: [
    "parties",
    "No suppliers yet",
    "சப்ளையர்கள் இல்லை",
    "Add a supplier to track purchases and payments.",
    "கொள்முதல் மற்றும் கொடுப்பனவுகளைக் கண்காணிக்க சப்ளையரைச் சேர்க்கவும்.",
  ],
  items: [
    "items",
    "No items yet",
    "பொருட்கள் இல்லை",
    "Add an item to start tracking stock.",
    "இருப்பைக் கண்காணிக்க பொருளைச் சேர்க்கவும்.",
  ],
  history: [
    "bills",
    "No transactions yet",
    "பரிவர்த்தனைகள் இல்லை",
    "Confirmed transactions will appear here.",
    "உறுதிசெய்த பரிவர்த்தனைகள் இங்கே தோன்றும்.",
  ],
  movements: [
    "items",
    "No stock movements yet",
    "சரக்கு நகர்வுகள் இல்லை",
    "Stock additions and deductions will appear here.",
    "சரக்கு வரவும் வெளியேற்றமும் இங்கே தோன்றும்.",
  ],
  search: [
    "filter",
    "No results found",
    "முடிவுகள் இல்லை",
    "Try another name or keyword.",
    "வேறு பெயர் அல்லது சொல்லைத் தேடவும்.",
  ],
  filtered: [
    "filter",
    "No matching records",
    "பொருந்தும் பதிவுகள் இல்லை",
    "Try changing your filters or date range.",
    "வடிப்பான்கள் அல்லது தேதி வரம்பை மாற்றவும்.",
  ],
  recycle: [
    "trash",
    "Recycle Bin is empty",
    "மீட்புப் பெட்டி காலியாக உள்ளது",
    "Archived records you can restore will appear here.",
    "மீட்டெடுக்கக்கூடிய காப்பகப் பதிவுகள் இங்கே தோன்றும்.",
  ],
} as const;

export function RecordEmpty({
  kind,
  action,
}: {
  kind: keyof typeof content;
  action?: ReactNode;
}) {
  const { locale } = useLocale();
  const [icon, en, ta, description, descriptionTa] = content[kind];
  return (
    <EmptyState
      icon={icon}
      title={locale === "ta" ? ta : en}
      description={locale === "ta" ? descriptionTa : description}
      action={action}
    />
  );
}
