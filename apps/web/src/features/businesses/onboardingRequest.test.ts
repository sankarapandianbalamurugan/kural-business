// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  forgetOnboardingRequest,
  onboardingRequest,
} from "./onboardingRequest";

const selfCrypto = globalThis.crypto;

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it("retains only a digest and reuses the same user-scoped request on retry", async () => {
  vi.stubGlobal("crypto", {
    randomUUID: () => selfCrypto.randomUUID(),
    subtle: {
      digest: async (_algorithm: string, input: Uint8Array) =>
        Uint8Array.of(input.length).buffer,
    },
  });
  const payload = "Synthetic shop and owner";
  const id = await onboardingRequest("synthetic-user", payload);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  expect(sessionStorage.getItem("synthetic-user")).not.toContain(payload);
  expect(await onboardingRequest("synthetic-user", payload)).toBe(id);
  expect(await onboardingRequest("another-user", payload)).not.toBe(id);
  const next = await onboardingRequest("synthetic-user", "Another shop");
  expect(next).not.toBe(id);
  forgetOnboardingRequest("synthetic-user", id!);
  expect(await onboardingRequest("synthetic-user", "Another shop")).toBe(next);
  forgetOnboardingRequest("synthetic-user", next!);
  expect(sessionStorage.getItem("synthetic-user")).toBeNull();
});
