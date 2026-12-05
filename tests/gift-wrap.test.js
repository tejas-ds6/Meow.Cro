import test from "node:test";
import assert from "node:assert/strict";
import { applyGiftWrap, giftWrapPrice } from "../server/gift-wrap.js";

test("gift wrap fee is calculated per unit for only selected products", () => {
  const items = [
    { id: "reader", qty: 2, unitPrice: 149 },
    { id: "flower", qty: 1, unitPrice: 99 }
  ];

  const { items: wrappedItems, giftWrapFee } = applyGiftWrap(items, ["reader"]);

  assert.equal(giftWrapPrice, 30);
  assert.deepEqual(wrappedItems.map((item) => item.giftWrap), [true, false]);
  assert.equal(giftWrapFee, 60);
  const allWrapped = applyGiftWrap(items, items.map((item) => item.id));
  assert.deepEqual(allWrapped.items.map((item) => item.giftWrap), [true, true]);
  assert.equal(allWrapped.giftWrapFee, 90);
});

test("gift wrap selection rejects unknown or duplicate product IDs", () => {
  const items = [{ id: "reader", qty: 1, unitPrice: 149 }];

  assert.throws(() => applyGiftWrap(items, ["missing"]), /valid products/);
  assert.throws(() => applyGiftWrap(items, ["reader", "reader"]), /valid products/);
  assert.throws(() => applyGiftWrap(items, "reader"), /valid products/);
});
