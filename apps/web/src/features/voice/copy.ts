import { useLocale } from "../../i18n/locale";
const strings = {
  entry: ["Voice entry", "குரல் பதிவு"],
  settings: ["Voice settings", "குரல் அமைப்புகள்"],
  enable: ["Record bills by voice", "குரலில் பில்களைப் பதிவு செய்க"],
  match: ["Suggest matching items", "பொருள் பொருத்தங்களைப் பரிந்துரைக்கவும்"],
  ask: ["Ask for a customer on sales", "விற்பனையில் வாடிக்கையாளரைக் கேட்கவும்"],
  off: [
    "Voice is off for this shop. The shop owner can enable it in Voice settings.",
    "இந்தக் கடையில் குரல் பதிவு முடக்கப்பட்டுள்ளது. கடை உரிமையாளர் அமைப்புகளில் இயக்கலாம்.",
  ],
  privacy: [
    "Audio or typed instructions are sent to the voice provider. Use only the information needed for this entry.",
    "ஒலி அல்லது தட்டச்சு வழிமுறைகள் குரல் சேவைக்கு அனுப்பப்படும். பதிவுக்குத் தேவையான தகவலை மட்டும் பயன்படுத்தவும்.",
  ],
  start: ["Start recording", "பதிவைத் தொடங்கு"],
  stop: ["Stop recording", "பதிவை நிறுத்து"],
  cancel: ["Discard recording", "ஒலிப்பதிவை நீக்கு"],
  process: ["Prepare draft", "வரைவைத் தயாரி"],
  manual: ["Manual entry", "கையால் பதிவு செய்க"],
  micDenied: [
    "Microphone access was denied. Enable it or enter the transaction manually.",
    "மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது. அனுமதி கொடுக்கவும் அல்லது கையால் பதிவு செய்யவும்.",
  ],
  micError: [
    "Recording is unavailable. Try again or use manual entry.",
    "ஒலிப்பதிவு கிடைக்கவில்லை. மீண்டும் முயலவும் அல்லது கையால் பதிவு செய்யவும்.",
  ],
  micSize: [
    "The audio was too large. Record a shorter command.",
    "ஒலி மிகவும் பெரியது. குறுகிய கட்டளையைப் பதிவு செய்யவும்.",
  ],
  micPending: [
    "Waiting for microphone permission…",
    "மைக்ரோஃபோன் அனுமதிக்காகக் காத்திருக்கிறது…",
  ],
  pending: ["Preparing the draft…", "வரைவு தயாராகிறது…"],
  failure: [
    "Voice processing failed. Retry or continue manually.",
    "குரல் செயலாக்கம் தோல்வியடைந்தது. மீண்டும் முயலவும் அல்லது கையால் தொடரவும்.",
  ],
  unavailable: [
    "Voice processing is unavailable. The provider may be unconfigured. Use manual entry or retry later.",
    "குரல் செயலாக்கம் கிடைக்கவில்லை. கையால் பதிவு செய்யவும் அல்லது பிறகு முயலவும்.",
  ],
  quota: [
    "The shop’s voice limit has been reached. Use manual entry.",
    "கடையின் குரல் வரம்பு எட்டப்பட்டது. கையால் பதிவு செய்யவும்.",
  ],
  typed: [
    "Type the command or clarification",
    "கட்டளை அல்லது விளக்கத்தைத் தட்டச்சு செய்யவும்",
  ],
  unknown: [
    "I could not identify a supported entry. Please repeat or use manual entry.",
    "ஆதரிக்கப்படும் பதிவை அடையாளம் காண முடியவில்லை. மீண்டும் சொல்லவும் அல்லது கையால் பதிவு செய்யவும்.",
  ],
  party: [
    "Choose the customer or supplier",
    "வாடிக்கையாளர் அல்லது சப்ளையரைத் தேர்ந்தெடுக்கவும்",
  ],
  item: [
    "Choose a matching item and confirm its unit",
    "பொருந்தும் பொருளையும் அதன் அலகையும் உறுதி செய்யவும்",
  ],
  blank: [
    "Choose or complete in the form",
    "தேர்ந்தெடுக்கவும் அல்லது படிவத்தில் நிறைவு செய்யவும்",
  ],
  walk: [
    "Confirm a fully paid walk-in sale",
    "முழுத் தொகை செலுத்திய நேரடி விற்பனையை உறுதிப்படுத்தவும்",
  ],
  review: ["Open draft form", "வரைவுப் படிவத்தைத் திற"],
  warning: [
    "Check the party, date, quantity, price, payment, tax and discount in the form. Fill any missing fields. The form’s usual tax and discount defaults still apply until you change them. Nothing is saved here.",
    "நபர், தேதி, அளவு, விலை, பணம், வரி, தள்ளுபடியை படிவத்தில் சரிபார்த்து விடுபட்டவற்றை நிரப்பவும். மாற்றும்வரை படிவத்தின் இயல்புநிலை வரியும் தள்ளுபடியும் பொருந்தும். இங்கு எதுவும் சேமிக்கப்படாது.",
  ],
  duplicate: [
    "This name resembles an existing record. Check the catalog before creating a new one.",
    "இந்தப் பெயர் ஏற்கெனவே உள்ள பதிவைப் போன்றது. புதிய பதிவு செய்யும்முன் பட்டியலைச் சரிபார்க்கவும்.",
  ],
  useExisting: [
    "Use an existing record or create it in the catalog first.",
    "ஏற்கெனவே உள்ள பதிவைப் பயன்படுத்தவும் அல்லது முதலில் பட்டியலில் உருவாக்கவும்.",
  ],
  save: ["Save", "சேமிக்கவும்"],
  mismatch: [
    "The spoken total differs from the calculated total. Check the amounts before confirming.",
    "சொல்லப்பட்ட மொத்தம் கணக்கிட்ட மொத்தத்திலிருந்து மாறுகிறது. உறுதிப்படுத்தும்முன் தொகைகளைச் சரிபார்க்கவும்.",
  ],
  useCalculated: ["Use calculated total", "கணக்கிட்ட மொத்தத்தைப் பயன்படுத்துக"],
  missing: ["Please provide:", "தயவுசெய்து வழங்கவும்:"],
  fieldDate: ["business date", "வணிகத் தேதி"],
  fieldName: ["name", "பெயர்"],
  fieldQuantity: ["quantity", "அளவு"],
  fieldPrice: ["price", "விலை"],
  fieldUnit: ["unit", "அலகு"],
  fieldAmount: ["amount", "தொகை"],
  fieldPaid: ["paid amount, or say credit", "செலுத்திய தொகை அல்லது கடன்"],
  fieldMethod: ["payment method", "பணம் செலுத்தும் முறை"],
  fieldCategory: ["expense category", "செலவு வகை"],
  customer: ["Customer", "வாடிக்கையாளர்"],
  supplier: ["Supplier", "சப்ளையர்"],
  saved: ["Voice settings saved.", "குரல் அமைப்புகள் சேமிக்கப்பட்டன."],
} as const;
export function useVoiceCopy() {
  const { locale, t } = useLocale();
  return {
    t,
    label: (key: keyof typeof strings) => strings[key][locale === "ta" ? 1 : 0],
  };
}
