import { useContext, type ReactNode } from "react";
import { WorkspaceBack } from "./workspaceBack";
import { Icon } from "./Icon";
import { Button } from "./ui";

export function SectionHeader({
  title,
  back,
  actions,
  className = "",
}: {
  title: string;
  back?: { label: string; onClick(): void };
  actions?: ReactNode;
  className?: string;
}) {
  const defaultBack = useContext(WorkspaceBack);
  const previous = back ?? defaultBack;
  return (
    <header
      className={`catalog-title section-header ${previous ? "section-header--back" : ""} ${className}`}
    >
      {previous && (
        <Button
          aria-label={previous.label}
          title={previous.label}
          onClick={previous.onClick}
        >
          <Icon name="back" />
        </Button>
      )}
      <h1>{title}</h1>
      {actions && <div className="section-header-actions">{actions}</div>}
    </header>
  );
}
