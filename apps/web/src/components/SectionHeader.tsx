import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { Button } from "./ui";

export function SectionHeader({
  title,
  back,
  actions,
}: {
  title: string;
  back?: { label: string; onClick(): void };
  actions?: ReactNode;
}) {
  return (
    <div className="catalog-title section-header">
      {back && (
        <Button
          aria-label={back.label}
          title={back.label}
          onClick={back.onClick}
        >
          <Icon name="back" />
        </Button>
      )}
      <h1>{title}</h1>
      {actions}
    </div>
  );
}
