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
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "../i18n/LocaleProvider";
import type { Business, Services } from "../lib/services";
import { App } from "./App";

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
  expect(services.businesses.create).toHaveBeenCalledTimes(1);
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
  fireEvent.click(await screen.findByRole("link", { name: "Log out" }));
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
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
