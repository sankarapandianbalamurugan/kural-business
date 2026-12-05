import { SectionHeader } from "../../components/SectionHeader";
import { markFormSaved } from "../../app/FormNavigationGuard";
import { useCallback, useState, type FormEvent } from "react";
import { Button, Card } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useVoiceCopy } from "./copy";
import type { VoiceService } from "./service";

export function VoiceSettingsPage({ service }: { service: VoiceService }) {
  const { label } = useVoiceCopy();
  const business = useBusiness().activeBusiness;
  const shop = business?.id ?? "";
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) => [await service.settings(shop, signal)],
      [service, shop],
    ),
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"saved" | "failure" | null>(null);
  const existing = records.rows[0];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || business?.role !== "owner") return;
    const control = event.currentTarget;
    const form = new FormData(control);
    setSaving(true);
    try {
      await service.save(shop, {
        enabled: form.has("enabled"),
        match: form.has("match"),
        ask: form.has("ask"),
      });
      markFormSaved(control);
      setNotice("saved");
      records.reload();
    } catch {
      setNotice("failure");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="finance-page reference-preferences">
      <SectionHeader title={label("settings")} />
      <RecordsState status={records.status} retry={records.reload} />
      {notice && <p role="status">{label(notice)}</p>}
      {existing && (
        <Card>
          <form onSubmit={save}>
            <fieldset disabled={saving || business?.role !== "owner"}>
              <label className="finance-check">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={existing.enabled}
                />
                {label("enable")}
              </label>
              <label className="finance-check">
                <input
                  type="checkbox"
                  name="match"
                  defaultChecked={existing.match}
                />
                {label("match")}
              </label>
              <label className="finance-check">
                <input
                  type="checkbox"
                  name="ask"
                  defaultChecked={existing.ask}
                />
                {label("ask")}
              </label>
              <Button type="submit" disabled={business?.role !== "owner"}>
                {label("save")}
              </Button>
            </fieldset>
          </form>
        </Card>
      )}
    </section>
  );
}
