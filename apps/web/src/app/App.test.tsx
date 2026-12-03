// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";
import { LocaleProvider } from "../i18n/LocaleProvider";
import { App } from "./App";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderAt(path: string) {
  render(
    <LocaleProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </LocaleProvider>,
  );
}

it("routes through all five workspace tabs and marks the active tab", () => {
  renderAt("/");
  const nav = within(screen.getByRole("navigation"));
  expect(nav.getAllByRole("link")).toHaveLength(5);
  for (const tab of ["Parties", "Bills", "Items", "More", "Home"]) {
    const link = nav.getByRole("link", { name: tab });
    fireEvent.click(link);
    expect(screen.getByRole("heading", { name: tab })).toBeTruthy();
    expect(link.getAttribute("aria-current")).toBe("page");
  }
});

it("localizes navigation without touching prototype storage", () => {
  localStorage.setItem("kural-demo-v1", "reference");
  renderAt("/items");
  fireEvent.click(screen.getByRole("button", { name: "தமிழ்" }));
  expect(screen.getByRole("heading", { name: "பொருட்கள்" })).toBeTruthy();
  expect(document.documentElement.lang).toBe("ta");
  expect(localStorage.getItem("kural-demo-v1")).toBe("reference");
});

it.each(["/onboarding", "/businesses", "/logout"])(
  "protects %s while auth is unavailable",
  (path) => {
    renderAt(path);
    expect(screen.getByRole("heading", { name: "Mobile login" })).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLInputElement).disabled).toBe(
      true,
    );
  },
);

it("labels the OTP route as unavailable", () => {
  renderAt("/verify");
  expect(
    screen.getByText("Verification requires a live SMS session."),
  ).toBeTruthy();
});
