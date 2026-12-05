import { giftWrapPrice } from "../public/gift-wrap.js";

export { giftWrapPrice };

export function applyGiftWrap(items, productIds) {
  if (!Array.isArray(productIds) || productIds.length > items.length) {
    throw new Error("Choose valid products for gift wrap.");
  }
  const selectedIds = new Set();
  for (const id of productIds) {
    if (typeof id !== "string" || selectedIds.has(id) || !items.some((item) => item.id === id)) {
      throw new Error("Choose valid products for gift wrap.");
    }
    selectedIds.add(id);
  }
  const wrappedItems = items.map((item) => ({
    ...item,
    giftWrap: selectedIds.has(item.id)
  }));
  const giftWrapFee = wrappedItems.reduce(
    (total, item) => total + (item.giftWrap ? item.qty * giftWrapPrice : 0),
    0
  );
  return { items: wrappedItems, giftWrapFee };
}
