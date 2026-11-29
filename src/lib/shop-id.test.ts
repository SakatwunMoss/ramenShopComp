import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHOP_ID_NAMESPACE, shopIdFromHotpepperId, uuidv5 } from "./shop-id";

describe("shopIdFromHotpepperId", () => {
  it("is deterministic", () => {
    const a = shopIdFromHotpepperId("J001234567");
    const b = shopIdFromHotpepperId("J001234567");
    assert.equal(a, b);
  });

  it("differs by hotpepper id", () => {
    assert.notEqual(
      shopIdFromHotpepperId("J001234567"),
      shopIdFromHotpepperId("J009999999"),
    );
  });

  it("matches RFC 4122 version 5 shape", () => {
    const id = uuidv5("hello", SHOP_ID_NAMESPACE);
    assert.match(
      id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
