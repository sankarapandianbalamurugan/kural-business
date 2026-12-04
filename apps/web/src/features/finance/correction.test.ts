// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { correctionKey, readCorrection, writeCorrection } from "./correction";

beforeEach(() => sessionStorage.clear());

it("keeps recovery payloads scoped to the user, shop, and original bill", () => {
  const key = correctionKey("alice", "shop-a", "bill-a");
  writeCorrection(key, { payload: { kind: "sale", amount_paise: "123" } });
  expect(readCorrection(key)?.payload?.amount_paise).toBe("123");
  expect(readCorrection(correctionKey("bob", "shop-a", "bill-a"))).toBeNull();
  expect(readCorrection(correctionKey("alice", "shop-b", "bill-a"))).toBeNull();
  expect(readCorrection(correctionKey("alice", "shop-a", "bill-b"))).toBeNull();
});

it("discards the draft after the replacement posts and handles corrupt storage", () => {
  const key = correctionKey("alice", "shop-a", "bill-a");
  writeCorrection(key, { payload: null, replacement: "bill-b" });
  expect(readCorrection(key)).toEqual({ payload: null, replacement: "bill-b" });
  sessionStorage.setItem(key, "{not json");
  expect(readCorrection(key)).toBeNull();
});
