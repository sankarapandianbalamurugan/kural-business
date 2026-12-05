import { SectionHeader } from "../../components/SectionHeader";
import { markFormSaved } from "../../app/FormNavigationGuard";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, Field } from "../../components/ui";
import { useLocale } from "../../i18n/locale";
import { categories } from "../../lib/services";
import { normalizeIndianMobile } from "../auth/phone";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import type { Paper } from "../invoices/document";
import type { SettingsService, ShopInput } from "./service";

function useText() {
  const { locale, t, changeLocale } = useLocale();
  return {
    locale,
    t,
    changeLocale,
    l: (en: string, ta: string) => (locale === "ta" ? ta : en),
  };
}
async function sanitizedLogo(file: File) {
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 262144)
    throw new Error("Logo format or size");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width > 2048 || bitmap.height > 2048)
      throw new Error("Logo dimensions");
    const canvas = document.createElement("canvas");
    const fit = Math.min(1, 384 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * fit));
    canvas.height = Math.max(1, Math.round(bitmap.height * fit));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No image context");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL("image/jpeg", 0.86).split(",")[1];
    if (!encoded || encoded.length > 349528)
      throw new Error("Logo output size");
    return encoded;
  } finally {
    bitmap.close();
  }
}
export function ShopSettingsPage({ service }: { service: SettingsService }) {
  const { l, t, locale, changeLocale } = useText();
  const [languageError, setLanguageError] = useState(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  async function setLanguage(value: "en" | "ta") {
    setLanguageBusy(true);
    setLanguageError(false);
    try {
      await service.setLanguage(value);
      changeLocale(value);
    } catch {
      setLanguageError(true);
    } finally {
      setLanguageBusy(false);
    }
  }
  const { activeBusiness, refresh } = useBusiness();
  const shop = activeBusiness?.id ?? "";
  const owner = activeBusiness?.role === "owner";
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) => [await service.shop(shop, signal)],
      [shop, service],
    ),
  );
  const data = records.rows[0];
  const lock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || lock.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const read = (key: string) => String(fields.get(key) ?? "").trim();
    lock.current = true;
    setSaving(true);
    setNotice("");
    try {
      const rawPhone = read("phone");
      const phone = rawPhone ? normalizeIndianMobile(rawPhone) : "";
      if (rawPhone && !phone) throw new Error("Invalid contact");
      const file = fields.get("logo");
      const replace = file instanceof File && file.size > 0;
      if (replace && fields.has("removeLogo"))
        throw new Error("Conflicting logo change");
      const upload = replace ? await sanitizedLogo(file) : null;
      const input: ShopInput = {
        p_name: read("name"),
        p_owner: read("owner"),
        p_category: read("category"),
        p_phone: phone ?? "",
        p_email: read("email"),
        p_address: read("address"),
        p_gstin: read("gstin"),
        p_prefix: read("prefix"),
        p_paper: read("paper") as Paper,
        p_footer: read("footer"),
        p_show_logo: fields.has("showLogo"),
        p_tax_inclusive: fields.has("taxInclusive"),
        p_whatsapp: fields.has("whatsapp"),
        p_logo_action: replace
          ? "replace"
          : fields.has("removeLogo")
            ? "remove"
            : "keep",
        p_image: upload,
        p_mime: upload ? "image/jpeg" : null,
      };
      await service.save(shop, input);
      const logoControl = form.elements.namedItem("logo");
      if (logoControl instanceof HTMLInputElement) logoControl.value = "";
      const removeControl = form.elements.namedItem("removeLogo");
      if (removeControl instanceof HTMLInputElement)
        removeControl.checked = false;
      markFormSaved(form);
      setNotice(l("Shop settings saved.", "கடை அமைப்புகள் சேமிக்கப்பட்டன."));
      records.reload();
      refresh(shop, true);
    } catch {
      setNotice(
        l(
          "Could not save. Check the fields and logo size, then try again.",
          "சேமிக்க முடியவில்லை. புலங்களையும் சின்னத்தின் அளவையும் சரிபார்த்து மீண்டும் முயலவும்.",
        ),
      );
    } finally {
      setSaving(false);
      lock.current = false;
    }
  }
  return (
    <section className="finance-page settings-page">
      <SectionHeader title={l("Shop settings", "கடை அமைப்புகள்")} />
      <Card>
        <label className="field">
          {l("Language", "மொழி")}
          <select
            aria-label={l("Language", "மொழி")}
            disabled={languageBusy}
            value={locale}
            onChange={(event) =>
              void setLanguage(event.target.value === "ta" ? "ta" : "en")
            }
          >
            <option value="en">English</option>
            <option value="ta">தமிழ்</option>
          </select>
        </label>
        {languageError && (
          <p role="alert">
            {l("Could not save language", "மொழியைச் சேமிக்க முடியவில்லை")}
          </p>
        )}
      </Card>
      <RecordsState status={records.status} retry={records.reload} />
      {notice && <p role="status">{notice}</p>}
      {data && (
        <Card>
          <form onSubmit={save}>
            <fieldset disabled={!owner || saving}>
              <section className="settings-group">
                <h2>{l("Shop profile", "கடை விவரங்கள்")}</h2>
                <Field
                  name="name"
                  label={l("Shop name", "கடை பெயர்")}
                  required
                  maxLength={120}
                  defaultValue={data.shop_name}
                />
                <Field
                  name="owner"
                  label={l("Owner name", "உரிமையாளர் பெயர்")}
                  required
                  maxLength={100}
                  defaultValue={data.owner_name}
                />
                <label className="field">
                  {l("Business category", "வணிக வகை")}
                  <select
                    aria-label={l("Business category", "வணிக வகை")}
                    name="category"
                    defaultValue={data.category}
                  >
                    {categories.map((category) => (
                      <option value={category} key={category}>
                        {t[`category_${category}`]}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  name="phone"
                  type="tel"
                  label={l("Contact number", "தொடர்பு எண்")}
                  defaultValue={data.phone ?? ""}
                />
                <Field
                  name="email"
                  type="email"
                  label={l("Email", "மின்னஞ்சல்")}
                  maxLength={254}
                  defaultValue={data.email ?? ""}
                />
                <Field
                  name="address"
                  label={l("Address", "முகவரி")}
                  maxLength={300}
                  defaultValue={data.address ?? ""}
                />
                <Field
                  name="gstin"
                  label={l("GSTIN (optional)", "GSTIN (விருப்பம்)")}
                  maxLength={15}
                  defaultValue={data.gstin ?? ""}
                />
                {data.logo && (
                  <img
                    src={`data:${data.logo.mime};base64,${data.logo.image_base64}`}
                    alt={l("Shop logo", "கடைச் சின்னம்")}
                    width={88}
                  />
                )}
                <Field
                  name="logo"
                  type="file"
                  accept="image/png,image/jpeg"
                  label={l(
                    "Replace logo (PNG or JPEG, up to 256 KB)",
                    "புதிய சின்னம் (PNG அல்லது JPEG, 256 KB வரை)",
                  )}
                />
                {data.logo && (
                  <label className="finance-check">
                    <input type="checkbox" name="removeLogo" />
                    {l("Remove logo", "சின்னத்தை நீக்கு")}
                  </label>
                )}
              </section>
              <section className="settings-group">
                <h2>{l("Invoice and billing", "ரசீது மற்றும் பில்லிங்")}</h2>
                <Field
                  name="prefix"
                  label={l("Invoice number prefix", "ரசீது எண் முன்னொட்டு")}
                  maxLength={12}
                  pattern="[A-Za-z0-9\\-]{1,12}"
                  required
                  defaultValue={data.receipt_prefix}
                />
                <label className="field">
                  {l("Print paper", "அச்சுக் காகிதம்")}
                  <select
                    aria-label={l("Print paper", "அச்சுக் காகிதம்")}
                    name="paper"
                    defaultValue={data.receipt_paper}
                  >
                    {["A4", "A5", "58mm", "80mm"].map((paper) => (
                      <option key={paper}>{paper}</option>
                    ))}
                  </select>
                </label>
                <Field
                  name="footer"
                  label={l("Invoice footer", "ரசீது அடிக்குறிப்பு")}
                  defaultValue={data.invoice_footer}
                  maxLength={300}
                />
                <label className="finance-check">
                  <input
                    type="checkbox"
                    name="showLogo"
                    defaultChecked={data.invoice_show_logo}
                  />
                  {l(
                    "Show logo on new invoices",
                    "புதிய ரசீதுகளில் சின்னத்தைக் காட்டு",
                  )}
                </label>
                <label className="finance-check">
                  <input
                    type="checkbox"
                    name="taxInclusive"
                    defaultChecked={data.new_item_tax_inclusive}
                  />
                  {l(
                    "Default new item prices to tax-inclusive",
                    "புதிய பொருள் விலைகள் வரி உள்ளடக்கியவை",
                  )}
                </label>
                <label className="finance-check">
                  <input
                    type="checkbox"
                    name="whatsapp"
                    defaultChecked={data.invoice_whatsapp_enabled}
                  />
                  {l(
                    "Show manual WhatsApp invoice sharing",
                    "கையால் WhatsApp பகிர்வைக் காட்டு",
                  )}
                </label>
              </section>
              <Button
                primary
                type="submit"
                disabled={!owner}
                className="access-submit"
              >
                {saving ? t.working : l("Save", "சேமி")}
              </Button>
            </fieldset>
          </form>
        </Card>
      )}
    </section>
  );
}

export function AccountPage({ service }: { service: SettingsService }) {
  const { l, t, locale, changeLocale } = useText();
  const navigate = useNavigate();
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) => [await service.account(signal)],
      [service],
    ),
  );
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const data = records.rows[0];
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await action();
      records.reload();
      setNotice(l("Saved.", "சேமிக்கப்பட்டது."));
    } catch {
      setNotice(
        l("Could not save. Try again.", "சேமிக்க முடியவில்லை. மீண்டும் முயலவும்."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="finance-page settings-page">
      <SectionHeader
        title={l("Account", "கணக்கு")}
        back={{
          label: l("Back", "பின்னால்"),
          onClick: () => {
            if (window.history.state?.idx > 0) navigate(-1);
            else navigate("/");
          },
        }}
      />
      <RecordsState status={records.status} retry={records.reload} />
      {notice && <p role="status">{notice}</p>}
      {data && (
        <>
          <Card>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                const name = String(fields.get("name") ?? "").trim();
                const language = fields.get("language") === "ta" ? "ta" : "en";
                void run(async () => {
                  await service.saveAccount(name, language);
                  markFormSaved(form);
                  changeLocale(language);
                });
              }}
            >
              <fieldset disabled={busy}>
                <Field
                  name="name"
                  label={l("Display name", "காட்சிப் பெயர்")}
                  required
                  maxLength={100}
                  defaultValue={data.profile?.display_name ?? ""}
                />
                <label className="field">
                  {t.language}
                  <select
                    name="language"
                    defaultValue={data.profile?.preferred_language ?? locale}
                  >
                    <option value="en">English</option>
                    <option value="ta">தமிழ்</option>
                  </select>
                </label>
                <Button primary type="submit" disabled={busy}>
                  {l("Save profile", "சுயவிவரத்தைச் சேமி")}
                </Button>
              </fieldset>
            </form>
          </Card>
          <Card>
            <h2>{l("Account closure", "கணக்கு மூடல்")}</h2>
            <p>
              {l(
                "Requests require operator review. Opening a request keeps your account and records active.",
                "கோரிக்கைக்கு நிர்வாக மதிப்பாய்வு தேவை. உங்கள் கணக்கும் பதிவுகளும் செயலில் இருக்கும்.",
              )}
            </p>
            <p>
              {l("Shops you currently own", "நீங்கள் தற்போது வைத்துள்ள கடைகள்")}:{" "}
              {data.owned}
            </p>
            {data.closure?.status === "requested" ? (
              <Button
                disabled={busy}
                onClick={() => void run(() => service.requestClosure(false))}
              >
                {l("Withdraw request", "கோரிக்கையைத் திரும்பப் பெறு")}
              </Button>
            ) : (
              <Button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      l(
                        "Request an account closure review?",
                        "கணக்கு மூடல் மதிப்பாய்வைக் கோரவா?",
                      ),
                    )
                  )
                    void run(() => service.requestClosure(true));
                }}
              >
                {l("Request a review", "மதிப்பாய்வு கோரு")}
              </Button>
            )}
          </Card>
        </>
      )}
    </section>
  );
}

export function HelpPage({ accountAvailable }: { accountAvailable: boolean }) {
  const { l, t } = useText();
  const phone = String(import.meta.env.VITE_SUPPORT_PHONE ?? "");
  const valid = /^\+[1-9][0-9]{7,14}$/.test(phone);
  return (
    <section className="finance-page settings-page">
      <SectionHeader title={l("Help and about", "உதவி மற்றும் விவரம்")} />
      <Card>
        <h2>{t.app}</h2>
        <p>
          {l(
            "Record sales, payments and stock for your shop. Check Bills for posted records. Use the business switcher to change shops.",
            "விற்பனை, பணம் மற்றும் இருப்பைப் பதிவு செய்யலாம். பதிவுகளை ரசீதுகளில் பார்க்கவும். கடையை மாற்ற கடைத் தேர்வைப் பயன்படுத்தவும்.",
          )}
        </p>
        {valid ? (
          <div className="access-links">
            <a href={`tel:${phone}`}>{l("Call support", "உதவிக்கு அழைக்கவும்")}</a>
            <a
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/${phone.slice(1)}`}
            >
              {l("WhatsApp support", "WhatsApp உதவி")}
            </a>
          </div>
        ) : (
          <p>
            {l(
              "A verified support contact has not been configured.",
              "சரிபார்க்கப்பட்ட உதவித் தொடர்பு அமைக்கப்படவில்லை.",
            )}
          </p>
        )}
        <div className="access-links">
          <Link to="/terms">{t.terms}</Link>
          <Link to="/privacy">{t.privacy}</Link>
        </div>
      </Card>
      <Card>
        <h2>{l("Frequently asked questions", "அடிக்கடி கேட்கப்படும் கேள்விகள்")}</h2>
        <details>
          <summary>
            {l("Can I correct a posted bill?", "பதிவு செய்த ரசீதைத் திருத்தலாமா?")}
          </summary>
          <p>
            {l(
              "Open the bill in Bills to see the available correction actions. A reversal keeps the original in your history. Review and confirm any replacement separately.",
              "கிடைக்கும் திருத்தச் செயல்களைப் பார்க்க ரசீதுகள் பகுதியில் ரசீதைத் திறக்கவும். திருப்புப் பதிவு அசல் ரசீதை வரலாற்றில் வைத்திருக்கும். மாற்றுப் பதிவைத் தனியாகச் சரிபார்த்து உறுதிப்படுத்தவும்.",
            )}
          </p>
        </details>
        <details>
          <summary>
            {l(
              "What if a payment confirmation is interrupted?",
              "பணம் பதிவிடும்போது இணைப்பு துண்டிக்கப்பட்டால் என்ன செய்வது?",
            )}
          </summary>
          <p>
            {l(
              "Return to the same shop and check whether the original request posted before entering it again. Use the recovery prompt if it appears.",
              "அதே கடைக்குத் திரும்பி, மீண்டும் உள்ளிடும் முன் அசல் கோரிக்கை பதிவானதா எனச் சரிபார்க்கவும். மீட்பு அறிவிப்பு தோன்றினால் அதைப் பயன்படுத்தவும்.",
            )}
          </p>
        </details>
        <details>
          <summary>
            {l(
              "How do I download a sales invoice?",
              "விற்பனை ரசீதை எப்படிப் பதிவிறக்குவது?",
            )}
          </summary>
          <p>
            {l(
              "Open an eligible sale in Bills, open its invoice, and choose Download PDF once the invoice is issued.",
              "ரசீதுகள் பகுதியில் தகுதியுள்ள விற்பனையைத் திறக்கவும். அதன் ரசீது வழங்கப்பட்ட பிறகு PDF பதிவிறக்கம் என்பதைத் தேர்ந்தெடுக்கவும்.",
            )}
          </p>
        </details>
        {accountAvailable && (
          <div className="access-links">
            <Link to="/account">
              {l("Account and closure review", "கணக்கும் மூடல் மதிப்பாய்வும்")}
            </Link>
          </div>
        )}
      </Card>
    </section>
  );
}
