// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createMemoryRouter,
  Link,
  MemoryRouter,
  RouterProvider,
} from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "../i18n/LocaleProvider";
import type { Business, Services } from "../lib/services";
import { App } from "./App";
import { FormNavigationGuard } from "./FormNavigationGuard";
import { AccountPage } from "../features/settings/SettingsPages";
import type { SettingsService } from "../features/settings/service";

const shop: Business = { id: "shop-a", name: "Test shop A", role: "owner" };
const secondShop: Business = {
  id: "shop-b",
  name: "Test shop B",
  role: "viewer",
};
const userId = "test-user";
const localeKey = "kural-production:locale";
const businessKey = `kural-production:business:${userId}`;

function fixture({
  user = userId as string | null,
  shops = [shop],
}: { user?: string | null; shops?: Business[] } = {}) {
  let listener: ((user: string | null) => void) | undefined;
  const emit = (value: string | null) => listener?.(value);
  const services = {
    auth: {
      restore: vi.fn(async () => user),
      subscribe: vi.fn((callback: (user: string | null) => void) => {
        listener = callback;
        return () => {
          listener = undefined;
        };
      }),
      signInWithPassword: vi.fn<Services["auth"]["signInWithPassword"]>(
        async () => {
          emit(userId);
        },
      ),
      requestOtp: vi.fn<Services["auth"]["requestOtp"]>(async () => {}),
      verifyOtp: vi.fn<Services["auth"]["verifyOtp"]>(async () => {
        emit(userId);
      }),
      signOut: vi.fn(async () => {
        emit(null);
      }),
    },
    businesses: {
      list: vi.fn(async () => shops),
      create: vi.fn<Services["businesses"]["create"]>(async () => shop.id),
    },
  } satisfies Services;
  return { services, emit };
}

function renderAt(path: string, services?: Services, emailLogin = false) {
  return render(
    <LocaleProvider>
      <MemoryRouter initialEntries={[path]}>
        <App services={services} emailLogin={emailLogin} />
      </MemoryRouter>
    </LocaleProvider>,
  );
}

beforeEach(() => localStorage.setItem(localeKey, "en"));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it("routes through the five authenticated workspace tabs", async () => {
  renderAt("/", fixture().services);
  const nav = within(await screen.findByRole("navigation"));
  expect(nav.getAllByRole("link")).toHaveLength(5);
  for (const tab of ["Parties", "Bills", "Items", "More", "Home"]) {
    const link = nav.getByRole("link", { name: tab });
    fireEvent.click(link);
    expect(screen.getByRole("heading", { name: tab })).toBeTruthy();
    expect(link.getAttribute("aria-current")).toBe("page");
  }
});

it("requires first-visit language selection and preserves prototype storage", async () => {
  localStorage.removeItem(localeKey);
  localStorage.setItem("kural-demo-v1", "reference");
  renderAt("/", fixture().services);
  fireEvent.click(await screen.findByRole("button", { name: "தமிழ்" }));
  expect(await screen.findByRole("heading", { name: "முகப்பு" })).toBeTruthy();
  expect(document.documentElement.lang).toBe("ta");
  expect(localStorage.getItem("kural-demo-v1")).toBe("reference");
  expect(localStorage.getItem(localeKey)).toBe("ta");
});

it.each(["/bills", "/onboarding", "/businesses", "/logout"])(
  "protects %s when signed out",
  async (path) => {
    const { services } = fixture({ user: null });
    renderAt(path, services);
    expect(
      await screen.findByRole("heading", { name: "Mobile login" }),
    ).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(services.businesses.list).not.toHaveBeenCalled();
  },
);

it("shows the branded splash until session restoration and restores authorized shop selection", async () => {
  localStorage.setItem(businessKey, secondShop.id);
  const { services } = fixture({ shops: [shop, secondShop] });
  let restore!: (value: string) => void;
  services.auth.restore.mockImplementation(
    () =>
      new Promise((resolve) => {
        restore = resolve;
      }),
  );
  renderAt("/items", services);
  expect(screen.getByRole("status").textContent).toContain("Checking session");
  expect(screen.queryByRole("navigation")).toBeNull();
  await act(async () => restore(userId));
  expect(await screen.findByRole("heading", { name: "Items" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: secondShop.name })).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Home" }));
  expect(screen.getByRole("link", { name: secondShop.name })).toBeTruthy();
});

it("uses the newest auth event if the restored session arrives late", async () => {
  const { services, emit } = fixture();
  let restore!: (value: string) => void;
  services.auth.restore.mockImplementation(
    () =>
      new Promise((resolve) => {
        restore = resolve;
      }),
  );
  renderAt("/", services);
  await act(async () => {
    emit(null);
    restore(userId);
  });
  expect(
    await screen.findByRole("heading", { name: "Mobile login" }),
  ).toBeTruthy();
  expect(services.businesses.list).not.toHaveBeenCalled();
});

it("disables login when Supabase configuration is unavailable", async () => {
  renderAt("/verify");
  expect(
    await screen.findByRole("heading", { name: "Mobile login" }),
  ).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: "Get OTP" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
});

async function requestOtp() {
  fireEvent.change(
    await screen.findByRole("textbox", { name: "Mobile number" }),
    { target: { value: "98765 43210" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Get OTP" }));
  await screen.findByRole("heading", { name: "Verify mobile number" });
}

it("validates and normalizes mobile and OTP input, then returns to the protected route", async () => {
  const { services } = fixture({ user: null });
  renderAt("/bills", services);
  const phone = await screen.findByRole("textbox", { name: "Mobile number" });
  fireEvent.change(phone, { target: { value: "1234" } });
  fireEvent.click(screen.getByRole("button", { name: "Get OTP" }));
  expect(screen.getByRole("alert").textContent).toContain("10-digit");
  expect(services.auth.requestOtp).not.toHaveBeenCalled();
  await requestOtp();
  expect(services.auth.requestOtp).toHaveBeenCalledWith("+919876543210");
  const otp = screen.getByRole("textbox", { name: "Six-digit code" });
  fireEvent.change(otp, { target: { value: "00" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));
  expect(screen.getByRole("alert").textContent).toContain("six-digit");
  expect(services.auth.verifyOtp).not.toHaveBeenCalled();
  fireEvent.paste(otp, { clipboardData: { getData: () => "000 000" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));
  expect(await screen.findByRole("heading", { name: "Bills" })).toBeTruthy();
});

it("enforces resend cooldown and reports expiry and transport errors without raw provider messages", async () => {
  const { services } = fixture({ user: null });
  const expiry = { code: "otp_expired", message: "raw provider diagnostic" };
  services.auth.verifyOtp
    .mockRejectedValueOnce(expiry)
    .mockRejectedValueOnce(new TypeError());
  renderAt("/", services);
  await requestOtp();
  expect(
    (screen.getByRole("button", { name: /Resend OTP/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Six-digit code" }), {
    target: { value: "000000" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "incorrect or has expired",
  );
  fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));
  await screen.findByText("Check your connection and try again.");
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
  await waitFor(
    () =>
      expect(
        (
          screen.getByRole("button", {
            name: "Resend OTP",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    { timeout: 2000 },
  );
  fireEvent.click(screen.getByRole("button", { name: "Resend OTP" }));
  await screen.findByText("A new code was requested.");
  expect(services.auth.requestOtp).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("raw provider diagnostic")).toBeNull();
});

it("prevents duplicate submissions and preserves the request ID across a retry", async () => {
  const { services } = fixture({ shops: [] });
  let reject!: (reason: Error) => void;
  services.businesses.create.mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  services.businesses.list.mockResolvedValueOnce([]).mockResolvedValue([shop]);
  renderAt("/", services);
  fireEvent.change(await screen.findByLabelText("Shop name"), {
    target: { value: "Test shop A" },
  });
  fireEvent.change(screen.getByLabelText("Owner name"), {
    target: { value: "Test owner" },
  });
  fireEvent.change(screen.getByLabelText("Business category"), {
    target: { value: "retail" },
  });
  const form = screen
    .getByRole("button", { name: "Create business" })
    .closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() =>
    expect(services.businesses.create).toHaveBeenCalledTimes(1),
  );
  await act(async () => reject(new Error()));
  await screen.findByRole("alert");
  fireEvent.submit(form);
  expect(await screen.findByRole("heading", { name: "Home" })).toBeTruthy();
  expect(services.businesses.create.mock.calls[1][1]).toBe(
    services.businesses.create.mock.calls[0][1],
  );
});

it("ignores a stale business selection, switches shops and clears the selection at logout", async () => {
  localStorage.setItem(businessKey, "revoked-shop");
  const { services } = fixture({ shops: [shop, secondShop] });
  renderAt("/", services);
  fireEvent.click(await screen.findByRole("button", { name: secondShop.name }));
  fireEvent.click(await screen.findByRole("link", { name: secondShop.name }));
  fireEvent.click(await screen.findByRole("button", { name: shop.name }));
  expect(await screen.findByRole("link", { name: shop.name })).toBeTruthy();
  expect(localStorage.getItem(businessKey)).toBe(shop.id);
  fireEvent.click(screen.getByRole("link", { name: "More" }));
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  const dialog = await screen.findByRole("dialog", { name: "Log out?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Log out" }));
  await screen.findByRole("heading", { name: "Mobile login" });
  expect(localStorage.getItem(businessKey)).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("unmounts private workspace state on session expiry", async () => {
  const { services, emit } = fixture();
  renderAt("/items", services);
  await screen.findByRole("heading", { name: "Items" });
  await act(async () => emit(null));
  await screen.findByRole("heading", { name: "Mobile login" });
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("keeps email login disabled by default", async () => {
  renderAt("/", fixture({ user: null }).services);
  expect(
    await screen.findByRole("heading", { name: "Mobile login" }),
  ).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Email login" })).toBeNull();
});

it("uses the same business onboarding after real-auth adapter sign-in", async () => {
  const { services } = fixture({ user: null, shops: [] });
  renderAt("/", services, true);
  fireEvent.change(await screen.findByLabelText("Email address"), {
    target: { value: "designer@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "test fixture only" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(
    await screen.findByRole("heading", { name: "Set up your business" }),
  ).toBeTruthy();
  expect(services.auth.signInWithPassword).toHaveBeenCalledWith(
    "designer@example.test",
    "test fixture only",
  );
  expect(services.auth.requestOtp).not.toHaveBeenCalled();
});

it("makes failed email sign-in generic and keeps mobile OTP reachable", async () => {
  const { services } = fixture({ user: null });
  services.auth.signInWithPassword.mockRejectedValueOnce({
    code: "email_not_confirmed",
    message: "provider detail",
  });
  renderAt("/", services, true);
  fireEvent.change(await screen.findByLabelText("Email address"), {
    target: { value: "designer@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "test fixture only" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Check your email and password",
  );
  expect(screen.queryByText("provider detail")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Mobile login" }));
  expect(await screen.findByRole("button", { name: "Get OTP" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Email login" })).toBeTruthy();
});

it("creates and searches customers and suppliers through the selected shop", async () => {
  const { services } = fixture();
  const parties: import("../features/catalog/model").Party[] = [];
  const catalog = catalogFixture();
  catalog.listParties.mockImplementation(async () => [...parties]);
  catalog.createParty.mockImplementation(async (_id, party) => {
    parties.push({
      ...party,
      id: party.kind,
      archived: false,
      has_transactions: false,
    });
  });
  renderAt("/parties", { ...services, catalog });
  fireEvent.click(await screen.findByRole("button", { name: /Add Customer/ }));
  fireEvent.change(screen.getByLabelText("Name", { exact: true }), {
    target: { value: "Example Customer" },
  });
  fireEvent.change(screen.getByLabelText("Mobile number (optional)"), {
    target: { value: "9876543210" },
  });
  expect(
    (screen.getByLabelText("Opening balance (optional)") as HTMLInputElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("button", { name: /Example Customer/ });
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "98765" },
  });
  expect(screen.getByRole("button", { name: /Example Customer/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Suppliers (0)" }));
  fireEvent.click(screen.getByRole("button", { name: /Add Supplier/ }));
  fireEvent.change(screen.getByLabelText("Name", { exact: true }), {
    target: { value: "Example Supplier" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("button", { name: /Example Supplier/ });
  expect(screen.getByRole("button", { name: "Suppliers (1)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Customers (1)" })).toBeTruthy();
  expect(catalog.createParty.mock.calls).toEqual([
    [
      shop.id,
      { kind: "customer", name: "Example Customer", phone: "+919876543210" },
    ],
    [shop.id, { kind: "supplier", name: "Example Supplier", phone: null }],
  ]);
});

it("saves an item in paise, opens details and shows stock as pending", async () => {
  const { services } = fixture();
  const items: import("../features/catalog/model").Item[] = [];
  const catalog = catalogFixture();
  catalog.listItems.mockImplementation(async () => [...items]);
  catalog.createItems.mockImplementation(async (_id, rows) => {
    items.push(...rows.map((row) => ({ ...row, id: row.name })));
  });
  renderAt("/items", { ...services, catalog });
  fireEvent.click(await screen.findByRole("button", { name: /Add New Item/ }));
  for (const [label, value] of [
    ["Item name", "Sample Bag"],
    ["Unit", "Bag"],
    ["Sale price", "110.25"],
    ["Purchase price", "80"],
  ]) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), {
      target: { value },
    });
  }
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.change(await screen.findByRole("searchbox"), {
    target: { value: "bag" },
  });
  fireEvent.click(await screen.findByRole("button", { name: /Sample Bag/ }));
  expect(screen.getByRole("heading", { name: "Item details" })).toBeTruthy();
  expect(screen.getByText("Stock tracking is pending.")).toBeTruthy();
  expect(catalog.createItems.mock.calls[0][0]).toBe(shop.id);
  expect(catalog.createItems.mock.calls[0][1][0].sale_paise).toBe(11025);
});

it("clears catalog records on shop switch and hides actions from a viewer", async () => {
  const { services } = fixture({ shops: [shop, secondShop] });
  const catalog = catalogFixture();
  catalog.listParties.mockImplementation(async (id) => [
    {
      id,
      name: id === shop.id ? "Owner Shop Party" : "Viewer Shop Party",
      kind: "customer",
      phone: null,
      archived: false,
      has_transactions: false,
    },
  ]);
  localStorage.setItem(businessKey, shop.id);
  renderAt("/parties", { ...services, catalog });
  expect(
    await screen.findByRole("button", { name: /Owner Shop Party/ }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("link", { name: "Home" }));
  fireEvent.click(screen.getByRole("link", { name: shop.name }));
  fireEvent.click(await screen.findByRole("button", { name: secondShop.name }));
  fireEvent.click(await screen.findByRole("link", { name: "Parties" }));
  expect(
    await screen.findByRole("button", { name: /Viewer Shop Party/ }),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Owner Shop Party/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Add Customer/ })).toBeNull();
  expect(catalog.listParties.mock.calls.map(([id]) => id)).toEqual([
    shop.id,
    secondShop.id,
  ]);
});

function catalogFixture() {
  type Catalog = NonNullable<Services["catalog"]>;
  return {
    listParties: vi.fn<Catalog["listParties"]>(async () => []),
    listItems: vi.fn<Catalog["listItems"]>(async () => []),
    createParty: vi.fn<Catalog["createParty"]>(async () => {}),
    updateParty: vi.fn<Catalog["updateParty"]>(async () => {}),
    archiveParty: vi.fn<Catalog["archiveParty"]>(async () => {}),
    deleteParty: vi.fn<Catalog["deleteParty"]>(async () => {}),
    createItem: vi.fn<Catalog["createItem"]>(async () => "new-item"),
    createItems: vi.fn<Catalog["createItems"]>(async () => {}),
    updateItem: vi.fn<Catalog["updateItem"]>(async () => {}),
  } satisfies Catalog;
}

it("locks the displayed item unit after stock activity while allowing prices to change", async () => {
  const { services } = fixture();
  const catalog = catalogFixture();
  catalog.listItems.mockResolvedValue([
    {
      id: "locked-item",
      name: "Locked Bag",
      unit: "Bag",
      has_stock_movements: true,
      sale_paise: 1000,
      purchase_paise: 800,
      sale_tax_mode: "inclusive",
      purchase_tax_mode: "inclusive",
      sale_tax_basis_points: 0,
      purchase_tax_basis_points: 0,
      sale_discount_mode: "fixed",
      purchase_discount_mode: "fixed",
      sale_discount: 0,
      purchase_discount: 0,
    },
  ]);
  renderAt("/items", { ...services, catalog });
  fireEvent.click(await screen.findByRole("button", { name: /Locked Bag/ }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(
    (screen.getByLabelText("Unit", { exact: true }) as HTMLInputElement)
      .disabled,
  ).toBe(true);
  expect(
    screen.getByText(/unit is locked because this item has stock history/),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Sale price", { exact: true }), {
    target: { value: "12" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(catalog.updateItem).toHaveBeenCalledWith(
      shop.id,
      "locked-item",
      expect.objectContaining({ unit: "Bag", sale_paise: 1200 }),
    ),
  );
});

it.each([
  ["en", "Frequently asked questions", "Can I correct a posted bill?"],
  ["ta", "அடிக்கடி கேட்கப்படும் கேள்விகள்", "பதிவு செய்த ரசீதைத் திருத்தலாமா?"],
])("offers transaction help in %s", async (locale, heading, question) => {
  localStorage.setItem(localeKey, locale);
  renderAt("/help", fixture().services);
  expect(await screen.findByRole("heading", { name: heading })).toBeTruthy();
  const summary = screen.getByText(question);
  expect(summary.tagName).toBe("SUMMARY");
  expect(summary.closest("details")?.textContent).toContain(question);
  expect(
    screen
      .getAllByRole("link")
      .some((link) => link.getAttribute("href") === "/account"),
  ).toBe(false);
});

it("keeps a failed account edit dirty and clears the navigation warning after a successful retry", async () => {
  const saveAccount = vi
    .fn<SettingsService["saveAccount"]>()
    .mockRejectedValueOnce(new Error("save failed"))
    .mockResolvedValueOnce(undefined);
  const service: SettingsService = {
    account: async () => ({
      profile: { display_name: "Meena", preferred_language: "en" },
      closure: null,
      owned: 1,
    }),
    saveAccount,
    requestClosure: vi.fn(),
    shop: vi.fn(),
    save: vi.fn(),
    defaults: vi.fn(),
    setLanguage: vi.fn(),
  };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const router = createMemoryRouter(
    [
      { path: "/", element: <h1>Home destination</h1> },
      {
        path: "/account",
        element: (
          <>
            <FormNavigationGuard />
            <AccountPage service={service} />
            <Link to="/">Return home</Link>
          </>
        ),
      },
    ],
    { initialEntries: ["/account"] },
  );
  render(
    <LocaleProvider>
      <RouterProvider router={router} />
    </LocaleProvider>,
  );
  fireEvent.input(await screen.findByLabelText("Display name"), {
    target: { value: "Meena R" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
  await screen.findByText("Could not save. Try again.");
  fireEvent.click(screen.getByRole("link", { name: "Return home" }));
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
  await screen.findByText("Saved.");
  fireEvent.click(screen.getByRole("link", { name: "Return home" }));
  expect(
    await screen.findByRole("heading", { name: "Home destination" }),
  ).toBeTruthy();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(saveAccount).toHaveBeenLastCalledWith("Meena R", "en");
});

it("updates unfiltered active party counts after archive and restore", async () => {
  const { services } = fixture();
  const catalog = catalogFixture();
  const customer = {
    id: "archive-customer",
    name: "Archive Customer",
    kind: "customer" as const,
    archived: false,
    phone: null,
    has_transactions: false,
  };
  catalog.listParties.mockImplementation(async () => [{ ...customer }]);
  catalog.archiveParty.mockImplementation(async (_business, _id, archived) => {
    customer.archived = archived;
  });
  renderAt("/parties", { ...services, catalog });
  await screen.findByRole("button", { name: "Customers (1)" });
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "missing" },
  });
  expect(screen.getByRole("button", { name: "Customers (1)" })).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
  fireEvent.click(
    await screen.findByRole("button", { name: /Archive Customer/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Party options" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Archive" }),
  );
  await screen.findByRole("button", { name: "Customers (0)" });

  fireEvent.click(screen.getByRole("link", { name: "More" }));
  fireEvent.click(screen.getByRole("link", { name: "Recycle Bin" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /Archive Customer/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Party options" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Restore" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: /Archive Customer/ }),
    ).toBeNull(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(screen.getByRole("link", { name: "Parties" }));
  expect(
    await screen.findByRole("button", { name: "Customers (1)" }),
  ).toBeTruthy();
});
