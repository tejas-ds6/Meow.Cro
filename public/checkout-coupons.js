export const checkoutCoupons = Object.freeze([
  Object.freeze({
    code: "XMAS15",
    title: "Christmas & New Year — 15% off",
    description: "On orders above ₹200",
    percent: 15,
    minimumSubtotal: 200,
    minimumItems: 1
  }),
  Object.freeze({
    code: "XMAS25",
    title: "Buy 2 items — 25% off",
    description: "2 or more items, order of ₹398 or more, at least one item at ₹199 or more",
    percent: 25,
    minimumSubtotal: 398,
    minimumSubtotalInclusive: true,
    minimumItems: 2,
    minimumItemPrice: 199
  })
]);

export function couponIneligibility(coupon, subtotal, itemCount, items = []) {
  const belowMinimum = coupon.minimumSubtotalInclusive
    ? subtotal < coupon.minimumSubtotal
    : subtotal <= coupon.minimumSubtotal;
  if (belowMinimum) {
    const requirement = coupon.minimumSubtotalInclusive ? "or more" : "over";
    return `Spend ${requirement} ₹${coupon.minimumSubtotal} to use this coupon.`;
  }
  if (itemCount < coupon.minimumItems) return "Add at least 2 items to use this coupon.";
  if (
    coupon.minimumItemPrice !== undefined &&
    !items.some((item) => Number(item.unitPrice) >= coupon.minimumItemPrice)
  ) {
    return `At least one item must cost ₹${coupon.minimumItemPrice} or more.`;
  }
  return "";
}

export function calculateCouponDiscount(code, subtotal, itemCount, items = []) {
  if (!code) return 0;
  const coupon = checkoutCoupons.find((offer) => offer.code === code);
  if (!coupon) throw new Error("That coupon is no longer available.");

  const reason = couponIneligibility(coupon, subtotal, itemCount, items);
  if (reason) throw new Error(reason);
  return subtotal * coupon.percent / 100;
}
