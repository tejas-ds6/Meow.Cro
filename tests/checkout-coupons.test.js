import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCouponDiscount,
  checkoutCoupons,
  couponIneligibility
} from "../public/checkout-coupons.js";

test("15% coupon requires a subtotal strictly above ₹200", () => {
  assert.equal(calculateCouponDiscount("XMAS15", 201, 1), 30.15);
  assert.match(couponIneligibility(checkoutCoupons[0], 200, 1), /over ₹200/);
  assert.throws(() => calculateCouponDiscount("XMAS15", 200, 1), /over ₹200/);
});

test("25% coupon requires two items, a subtotal of at least ₹398, and one item at ₹199 or more", () => {
  const eligibleItems = [
    { unitPrice: 199 },
    { unitPrice: 250 }
  ];
  assert.equal(calculateCouponDiscount("XMAS25", 449, 2, eligibleItems), 112.25);
  assert.match(couponIneligibility(checkoutCoupons[1], 449, 1, eligibleItems), /at least 2 items/);
  assert.throws(() => calculateCouponDiscount("XMAS25", 449, 1, eligibleItems), /at least 2 items/);
  assert.match(couponIneligibility(checkoutCoupons[1], 397, 2, eligibleItems), /or more ₹398/);
  assert.throws(() => calculateCouponDiscount("XMAS25", 397, 2, eligibleItems), /or more ₹398/);
  assert.equal(calculateCouponDiscount("XMAS25", 398, 2, eligibleItems), 99.5);
  assert.equal(calculateCouponDiscount("XMAS25", 402, 2, [{ unitPrice: 199 }, { unitPrice: 203 }]), 100.5);
  assert.throws(
    () => calculateCouponDiscount("XMAS25", 401, 2, [{ unitPrice: 198 }, { unitPrice: 198 }]),
    /₹199 or more/
  );
});

test("unknown coupon codes are rejected and no coupon gives no discount", () => {
  assert.equal(calculateCouponDiscount("", 500, 3), 0);
  assert.throws(() => calculateCouponDiscount("INVALID", 500, 3), /no longer available/);
});
