import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCouponDiscount,
  checkoutCoupons,
  couponIneligibility
} from "../public/checkout-coupons.js";

test("25% coupon requires a subtotal strictly above ₹200", () => {
  assert.equal(calculateCouponDiscount("XMAS25", 201, 1), 50.25);
  assert.match(couponIneligibility(checkoutCoupons[0], 200, 1), /over ₹200/);
  assert.throws(() => calculateCouponDiscount("XMAS25", 200, 1), /over ₹200/);
});

test("30% coupon requires two cart items and a subtotal above ₹200", () => {
  assert.equal(calculateCouponDiscount("XMAS30", 300, 2), 90);
  assert.match(couponIneligibility(checkoutCoupons[1], 300, 1), /at least 2 items/);
  assert.throws(() => calculateCouponDiscount("XMAS30", 300, 1), /at least 2 items/);
  assert.throws(() => calculateCouponDiscount("XMAS30", 200, 2), /over ₹200/);
});

test("unknown coupon codes are rejected and no coupon gives no discount", () => {
  assert.equal(calculateCouponDiscount("", 500, 3), 0);
  assert.throws(() => calculateCouponDiscount("INVALID", 500, 3), /no longer available/);
});
