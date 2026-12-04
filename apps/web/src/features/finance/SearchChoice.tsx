import { useEffect, useId, useState } from "react";
import { useFinanceCopy } from "./copy";

type Choice = { id: string; text: string };
export function SearchChoice({
  label,
  selected,
  choices,
  search,
  onSelect,
  onCreate,
}: {
  label: string;
  selected?: Choice;
  choices: Choice[];
  search?: (term: string, signal: AbortSignal) => Promise<Choice[]>;
  onCreate?(name: string): void;
  onSelect(choice: Choice | undefined): void;
}) {
  const { locale } = useFinanceCopy();
  const [query, setQuery] = useState<string | null>(null);
  const [result, setResult] = useState<Choice[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("ready");
  const [active, setActive] = useState(0);
  const id = useId();
  const open = query !== null;
  useEffect(() => {
    if (query === null || !search || !query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void search(query.trim(), controller.signal).then(
        (rows) => {
          if (!controller.signal.aborted) {
            setResult(rows);
            setStatus("ready");
          }
        },
        () => {
          if (!controller.signal.aborted) setStatus("error");
        },
      );
    }, 240);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, search]);
  const matches =
    search && query?.trim()
      ? result
      : choices
          .filter(
            (row) =>
              !query ||
              row.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
          )
          .slice(0, 15);
  function select(choice: Choice | undefined) {
    onSelect(choice);
    setQuery(null);
  }
  return (
    <div
      className="reference-search-choice"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setQuery(null);
      }}
    >
      <label className="field">
        {label}
        <input
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={
            open && status === "ready" && matches[active]
              ? id + "-" + active
              : undefined
          }
          value={query ?? selected?.text ?? ""}
          onFocus={() => {
            setQuery("");
            setStatus("ready");
            setActive(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setResult([]);
            setStatus(search && e.target.value.trim() ? "loading" : "ready");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setQuery(null);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) setQuery("");
              else
                setActive(
                  Math.max(
                    0,
                    Math.min(
                      matches.length - 1,
                      active + (e.key === "ArrowDown" ? 1 : -1),
                    ),
                  ),
                );
            }
            if (e.key === "Enter" && open) {
              e.preventDefault();
              if (status === "ready" && matches[active])
                select(matches[active]);
              else if (status === "ready" && query?.trim() && onCreate) {
                onCreate(query.trim());
                setQuery(null);
              }
            }
          }}
        />
      </label>
      {open && (
        <div className="reference-suggestions">
          {status !== "ready" && (
            <p role="status">
              {status === "loading"
                ? locale === "ta"
                  ? "தேடுகிறது…"
                  : "Searching…"
                : locale === "ta"
                  ? "தேடல் தோல்வி"
                  : "Search failed. Try again."}
            </p>
          )}
          {status === "ready" && !matches.length && (
            <p role="status">
              {locale === "ta" ? "பொருத்தம் இல்லை" : "No matches"}
            </p>
          )}
          <ul role="listbox" id={id} aria-label={label}>
            {status === "ready" &&
              matches.map((choice, index) => (
                <li
                  key={choice.id}
                  id={id + "-" + index}
                  data-choice-id={choice.id}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(choice)}
                >
                  {choice.text}
                </li>
              ))}
          </ul>
          {status === "ready" &&
            !matches.length &&
            query?.trim() &&
            onCreate && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onCreate(query.trim());
                  setQuery(null);
                }}
              >
                {locale === "ta" ? "புதிய பொருளைச் சேர்க்கவும்" : "Create new item"}
              </button>
            )}
          {selected && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(undefined)}
            >
              {locale === "ta" ? "அழி" : "Clear selection"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
