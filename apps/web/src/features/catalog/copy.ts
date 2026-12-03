import { useLocale } from "../../i18n/locale";

const strings = {
  customers: ["Customers", "வாடிக்கையாளர்கள்"],
  suppliers: ["Suppliers", "சப்ளையர்கள்"],
  partyType: ["Party type", "நபர் வகை"],
  searchParties: [
    "Search by name or mobile number",
    "பெயர் அல்லது மொபைல் எண்ணைத் தேடுக",
  ],
  addCustomer: ["Add Customer", "வாடிக்கையாளரைச் சேர்க்க"],
  addSupplier: ["Add Supplier", "சப்ளையரைச் சேர்க்க"],
  customerDetails: ["Customer details", "வாடிக்கையாளர் விவரங்கள்"],
  supplierDetails: ["Supplier details", "சப்ளையர் விவரங்கள்"],
  active: ["Active", "செயலில்"],
  archived: ["Archived", "காப்பகத்தில்"],
  archive: ["Archive", "காப்பகப்படுத்து"],
  restore: ["Restore", "மீட்டமை"],
  name: ["Name", "பெயர்"],
  phone: ["Mobile number (optional)", "மொபைல் எண் (விருப்பம்)"],
  opening: ["Opening balance (optional)", "தொடக்க நிலுவை (விருப்பம்)"],
  openingPending: [
    "Opening balances will be available when secure transactions are added.",
    "பாதுகாப்பான பரிவர்த்தனைகள் சேர்க்கப்பட்டதும் தொடக்க நிலுவையைப் பதிவு செய்யலாம்.",
  ],
  locked: [
    "This party has transactions. You can archive the record, but editing and deletion are locked.",
    "இந்த நபருக்குப் பரிவர்த்தனைகள் உள்ளன. பதிவைக் காப்பகப்படுத்தலாம். திருத்தவோ நீக்கவோ முடியாது.",
  ],
  delete: ["Delete", "நீக்கு"],
  confirmDelete: [
    "Permanently delete this party?",
    "இந்த நபரை நிரந்தரமாக நீக்கவா?",
  ],
  edit: ["Edit", "திருத்து"],
  back: ["Back", "திரும்பு"],
  save: ["Save", "சேமி"],
  cancel: ["Cancel", "ரத்து செய்"],
  loading: ["Loading records…", "பதிவுகள் ஏற்றப்படுகின்றன…"],
  loadError: ["Could not load records.", "பதிவுகளை ஏற்ற முடியவில்லை."],
  saveError: [
    "Could not save the change. Check your access and try again.",
    "மாற்றத்தைச் சேமிக்க முடியவில்லை. அணுகலைச் சரிபார்த்து மீண்டும் முயலவும்.",
  ],
  duplicate: [
    "A record with that name or number already exists in this shop.",
    "இந்தப் பெயர் அல்லது எண் கொண்ட பதிவு கடையில் ஏற்கனவே உள்ளது.",
  ],
  empty: ["No records here yet.", "இங்கே இன்னும் பதிவுகள் இல்லை."],
  noResults: ["No matching records.", "பொருந்தும் பதிவுகள் இல்லை."],
  invalidParty: [
    "Enter a name and, if provided, a valid Indian mobile number.",
    "பெயரையும், கொடுத்திருந்தால் சரியான இந்திய மொபைல் எண்ணையும் உள்ளிடவும்.",
  ],
  searchItems: ["Search items", "பொருட்களைத் தேடுக"],
  addItem: ["Add New Item", "புதிய பொருள் சேர்க்க"],
  itemDetails: ["Item details", "பொருள் விவரங்கள்"],
  itemName: ["Item name", "பொருள் பெயர்"],
  unit: ["Unit", "அலகு"],
  sale: ["Sale price", "விற்பனை விலை"],
  purchase: ["Purchase price", "கொள்முதல் விலை"],
  taxMode: ["Price includes tax?", "விலையில் வரி உள்ளதா?"],
  inclusive: ["Tax inclusive", "வரி உட்பட"],
  exclusive: ["Tax exclusive", "வரி இல்லாமல்"],
  taxRate: ["Tax (%)", "வரி (%)"],
  discount: ["Discount", "தள்ளுபடி"],
  discountMode: ["Discount type", "தள்ளுபடி வகை"],
  fixed: ["Fixed (₹)", "நிலையானது (₹)"],
  percent: ["Percentage (%)", "சதவீதம் (%)"],
  finalPrice: ["Final unit price", "இறுதி அலகு விலை"],
  stock: ["Stock", "இருப்பு"],
  unitLocked: [
    "The unit is locked because this item has stock history. Prices can still be edited.",
    "இந்தப் பொருளுக்கு இருப்பு வரலாறு இருப்பதால் அலகை மாற்ற முடியாது. விலைகளை மாற்றலாம்.",
  ],
  stockPending: [
    "Stock tracking is pending.",
    "இருப்புக் கண்காணிப்பு இன்னும் சேர்க்கப்படவில்லை.",
  ],
  invalidItem: [
    "Check the item name, unit, prices, taxes and discounts.",
    "பொருள் பெயர், அலகு, விலைகள், வரிகள் மற்றும் தள்ளுபடிகளைச் சரிபார்க்கவும்.",
  ],
  export: ["Export CSV", "CSV ஏற்றுமதி"],
  import: ["Import CSV", "CSV இறக்குமதி"],
  template: ["Download template", "மாதிரி கோப்பைப் பதிவிறக்குக"],
  chooseFile: ["Choose an item CSV", "பொருள் CSV கோப்பைத் தேர்ந்தெடுக்கவும்"],
  importHelp: [
    "Use the template or an export from this screen. Review the rows before importing.",
    "மாதிரி அல்லது இந்தத் திரையிலிருந்து ஏற்றுமதி செய்த கோப்பைப் பயன்படுத்தவும். இறக்குமதிக்கு முன் வரிசைகளைச் சரிபார்க்கவும்.",
  ],
  importInvalid: [
    "Check the CSV headers and values. Use unique names and add up to 500 rows.",
    "CSV தலைப்புகளையும் மதிப்புகளையும் சரிபார்க்கவும். தனித்த பெயர்களுடன் 500 வரிசைகள் வரை சேர்க்கலாம்.",
  ],
  importCount: ["Items ready to import", "இறக்குமதிக்குத் தயாரான பொருட்கள்"],
} as const;

export function useCatalogCopy() {
  const context = useLocale();
  return {
    ...context,
    label: (key: keyof typeof strings) =>
      strings[key][context.locale === "ta" ? 1 : 0],
  };
}
