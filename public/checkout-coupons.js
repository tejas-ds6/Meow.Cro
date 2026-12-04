export const checkoutCoupons = Object.freeze([
  Object.freeze({
    code: "XMAS25",
    title: "Christmas & New Year — 25% off",
    description: "On orders above ₹200",
    percent: 25,
    minimumSubtotal: 200,
    minimumItems: 1
  }),
  Object.freeze({
    code: "XMAS30",
    title: "Buy 2 items — 30% off",
    description: "2 or more items, order above ₹200",
    percent: 30,
    minimumSubtotal: 200,
    minimumItems: 2
  })
]);

export function couponIneligibility(coupon, subtotal, itemCount) {
  if (subtotal <= coupon.minimumSubtotal) return "Spend over ₹200 to use this coupon.";
  if (itemCount < coupon.minimumItems) return "Add at least 2 items to use this coupon.";
  return "";
}

export function calculateCouponDiscount(code, subtotal, itemCount) {
  if (!code) return 0;
  const coupon = checkoutCoupons.find((offer) => offer.code === code);
  if (!coupon) throw new Error("That coupon is no longer available.");

  const reason = couponIneligibility(coupon, subtotal, itemCount);
  if (reason) throw new Error(reason);
  return subtotal * coupon.percent / 100;
}
