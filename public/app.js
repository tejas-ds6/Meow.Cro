import { getProduct, imageUrl, products } from "./catalog.js?v=flat-products-20261104";
import { calculateCouponDiscount, checkoutCoupons, couponIneligibility } from "./checkout-coupons.js";
import { createCartStore } from "./cart-store.js";
import { giftWrapPrice } from "./gift-wrap.js";
import { tabSessionHeaders, tabSessionId } from "./tab-session.js?v=tab-session-20261106";

const formatPrice = (amount) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: Number.isInteger(amount) ? 0 : 2
}).format(amount);
const orderStorageKey = "crosia-last-order";
let selectedCouponCode = "";
const browserStorage = {
  getItem(key) {
    return window.localStorage.getItem(key);
  },
  setItem(key, value) {
    window.localStorage.setItem(key, value);
  }
};
const readStorage = (key, fallback) => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch (error) {
    console.error(`Unable to read Crosia storage key "${key}".`, error);
    return fallback;
  }
};

const cartStore = createCartStore({
  storage: browserStorage,
  getProduct,
  onStorageError(error, operation) {
    console.error(`Unable to ${operation === "read" ? "read" : "save"} your Meow.Cro bag.`, error);
    if (operation === "write") showToast("Your bag couldn't be saved in this browser. Please keep this tab open.");
  }
});
const checkoutGiftWrapParams = new URLSearchParams(window.location.search);
let giftWrapProductIds = new Set(checkoutGiftWrapParams.getAll("giftWrapItem"));
if (!checkoutGiftWrapParams.has("giftWrapItem") && checkoutGiftWrapParams.get("giftWrap") === "1") {
  giftWrapProductIds = new Set(cartStore.items.map((item) => item.id));
}

function showToast(message) {
  const region = document.querySelector(".toast-region");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  region.append(toast);
  requestAnimationFrame(() => toast.classList.add("toast-visible"));
  window.setTimeout(() => {
    toast.classList.remove("toast-visible");
    window.setTimeout(() => toast.remove(), 300);
  }, 2600);
}

function initializeEmailForm(selector, endpoint, successMessage, getValues = (form) => Object.fromEntries(new FormData(form).entries())) {
  document.querySelector(selector)?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;

    const button = form.querySelector('[type="submit"]');
    const originalButtonText = button.innerHTML;
    button.disabled = true;
    button.textContent = "Sending…";
    try {
      await postEmail(endpoint, getValues(form));
      form.reset();
      showToast(successMessage);
    } catch (error) {
      console.error(`Unable to submit ${selector}.`, error);
      showToast(error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = originalButtonText;
    }
  });
}

async function postJson(endpoint, values, headers = {}) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: tabSessionHeaders({ "Content-Type": "application/json", "Accept": "application/json", ...headers }),
      body: JSON.stringify(values)
    });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new Error("We couldn't reach the server. Check your connection and try again.");
  }
  const responseType = response.headers.get("content-type") || "unknown content type";
  let responseBody;
  try {
    responseBody = await response.text();
  } catch {
    throw new Error(`Couldn't read the server response (HTTP ${response.status}). Please retry.`);
  }
  let result;
  try {
    result = JSON.parse(responseBody);
  } catch {
    throw new Error(`The server returned a non-JSON response (HTTP ${response.status}, ${responseType}). Restart or redeploy the updated Node server, then reload checkout.`);
  }
  if (!response.ok) throw new Error(result.error || "We couldn't complete that just now. Please try again.");
  return result;
}

const postEmail = postJson;

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Razorpay Checkout couldn't load. Check your connection and try again."));
    document.head.append(script);
  });
}

function renderProductCard(product, index) {
  const name = escapeHtml(product.name.trim());
  const category = escapeHtml(product.category);
  const color = escapeHtml(product.color);
  const id = escapeHtml(product.id);
  return `<article class="product-card reveal" style="--reveal-delay:${(index % 4) * 75}ms">
    <button class="product-card-view" type="button" data-view="${id}" aria-label="View details for ${name}">
      <span class="product-card-photo"><img src="${imageUrl(product.image)}" alt="${escapeHtml(product.alt)}" loading="lazy"><span class="product-card-category">${category}</span><span class="product-badge">${escapeHtml(product.label)}</span></span>
      <span class="product-card-front-info"><span class="product-card-title">${name}</span><span class="product-card-front-meta"><span>${formatPrice(product.price)}</span><span>${color}</span></span></span>
    </button>
    <div class="product-card-actions"><button class="button button-primary product-card-add" type="button" data-add="${id}" aria-label="Add ${name} to your bag">Add to bag <span>→</span></button></div>
  </article>`;
}

function observeReveals(root = document) {
  const items = root.querySelectorAll(".reveal:not(.is-visible)");
  if (!("IntersectionObserver" in window)) {
    items.forEach((item) => item.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        currentObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -25px 0px" });
  items.forEach((item) => observer.observe(item));
}

function initializeHomePosterCarousel() {
  const dialog = document.querySelector("[data-sale-poster-dialog]");
  const carousel = document.querySelector("[data-poster-carousel]");
  if (!dialog || !carousel) return;

  const slides = [...carousel.querySelectorAll("[data-poster-slide]")];
  const indicators = [...carousel.querySelectorAll("[data-poster-index]")];
  if (slides.length < 2) return;

  let activeIndex = 0;
  let timer;
  const showSlide = (index) => {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      slide.hidden = slideIndex !== activeIndex;
      slide.setAttribute("aria-hidden", String(slideIndex !== activeIndex));
    });
    indicators.forEach((indicator, indicatorIndex) => {
      if (indicatorIndex === activeIndex) indicator.setAttribute("aria-current", "true");
      else indicator.removeAttribute("aria-current");
    });
  };
  const stop = () => window.clearInterval(timer);
  const start = () => {
    stop();
    if (!dialog.matches(":hover") && !carousel.contains(document.activeElement) &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      timer = window.setInterval(() => showSlide(activeIndex + 1), 6000);
    }
  };

  carousel.querySelector("[data-poster-previous]")?.addEventListener("click", () => {
    showSlide(activeIndex - 1);
    start();
  });
  carousel.querySelector("[data-poster-next]")?.addEventListener("click", () => {
    showSlide(activeIndex + 1);
    start();
  });
  indicators.forEach((indicator) => indicator.addEventListener("click", () => {
    showSlide(Number(indicator.dataset.posterIndex));
    start();
  }));
  dialog.querySelector("[data-poster-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", stop);
  dialog.addEventListener("mouseenter", stop);
  dialog.addEventListener("mouseleave", start);
  carousel.addEventListener("focusin", stop);
  carousel.addEventListener("focusout", (event) => {
    if (!carousel.contains(event.relatedTarget)) start();
  });
  showSlide(activeIndex);
  dialog.showModal();
  start();
}

function renderProducts(filter = "All", sort = "popular", search = "") {
  document.querySelectorAll("[data-products]").forEach((container) => {
    const isFeatured = container.dataset.products === "featured";
    let visible = products.filter((product) => (!isFeatured || product.featured) &&
      (filter === "All" || product.category === filter) &&
      `${product.name} ${product.category} ${product.color}`.toLowerCase().includes(search.toLowerCase()));
    if (sort === "low") visible.sort((a, b) => a.price - b.price);
    if (sort === "high") visible.sort((a, b) => b.price - a.price);
    container.innerHTML = visible.map(renderProductCard).join("");
    observeReveals(container);
    const empty = document.querySelector(".empty-filter");
    if (empty) empty.hidden = visible.length > 0;
  });
}

function renderCart() {
  const count = cartStore.quantity();
  document.querySelectorAll(".bag-count").forEach((element) => {
    element.textContent = count;
    element.classList.toggle("count-pop", count > 0);
  });
  document.querySelectorAll(".drawer-count").forEach((element) => element.textContent = `(${count})`);
  document.querySelectorAll(".cart-subtotal strong").forEach((element) => element.textContent = formatPrice(cartStore.total()));
  document.querySelectorAll(".cart-items").forEach((container) => {
    container.innerHTML = cartStore.items.map((item) => {
      const product = getProduct(item.id);
      if (!product) return "";
      return `<article class="cart-line"><img src="${imageUrl(product.image, 180)}" alt="" loading="lazy"><div class="cart-line-info"><h3>${product.name}</h3><span>${formatPrice(product.price)}</span><div class="quantity-control"><button type="button" data-qty="${product.id}" data-change="-1" aria-label="Remove one ${product.name}">−</button><span>${item.qty}</span><button type="button" data-qty="${product.id}" data-change="1" aria-label="Add one ${product.name}">+</button></div></div><button class="remove-item" type="button" data-remove="${product.id}" aria-label="Remove ${product.name} from your bag">×</button></article>`;
    }).join("");
  });
  document.querySelectorAll(".cart-empty").forEach((element) => element.hidden = count > 0);
  document.querySelectorAll(".cart-bottom").forEach((element) => element.hidden = count === 0);
  const drawer = document.querySelector(".cart-drawer");
  if (drawer) drawer.classList.toggle("cart-has-items", count > 0);
  let floatingCheckout = document.querySelector(".floating-checkout");
  if (!floatingCheckout) {
    floatingCheckout = document.createElement("a");
    floatingCheckout.className = "floating-checkout";
    floatingCheckout.href = "order.html";
    floatingCheckout.setAttribute("aria-label", "Go to checkout");
    document.body.append(floatingCheckout);
  }
  floatingCheckout.hidden = count === 0 || Boolean(document.querySelector("#checkout-form"));
  document.body.classList.toggle("has-floating-checkout", !floatingCheckout.hidden);
  floatingCheckout.textContent = `Checkout · ${count} ${count === 1 ? "item" : "items"} · ${formatPrice(cartStore.total())} →`;
  renderCheckoutSummary();
}

function renderCheckoutSummary() {
  const target = document.querySelector(".checkout-items");
  if (!target) return;
  const items = cartStore.items;
  const productIds = new Set(items.map((item) => item.id));
  giftWrapProductIds = new Set([...giftWrapProductIds].filter((id) => productIds.has(id)));
  const couponItems = items.map((item) => ({
    id: item.id,
    qty: item.qty,
    unitPrice: getProduct(item.id)?.price
  }));
  const subtotal = cartStore.total();
  const itemCount = cartStore.quantity();
  const selectedCoupon = checkoutCoupons.find((coupon) => coupon.code === selectedCouponCode);
  if (selectedCoupon && couponIneligibility(selectedCoupon, subtotal, itemCount, couponItems)) {
    selectedCouponCode = "";
  }
  const discount = selectedCouponCode
    ? calculateCouponDiscount(selectedCouponCode, subtotal, itemCount, couponItems)
    : 0;
  const giftWrapFee = items.reduce(
    (total, item) => total + (giftWrapProductIds.has(item.id) ? item.qty * giftWrapPrice : 0),
    0
  );
  const giftWrapRow = document.querySelector(".summary-gift-wrap");
  if (giftWrapRow) {
    giftWrapRow.hidden = giftWrapFee === 0;
    giftWrapRow.querySelector(".summary-gift-wrap-value").textContent = formatPrice(giftWrapFee);
  }
  const couponOptions = document.querySelector(".coupon-options");
  if (couponOptions) {
    couponOptions.innerHTML = checkoutCoupons.map((coupon) => {
      const selected = coupon.code === selectedCouponCode;
      const reason = couponIneligibility(coupon, subtotal, itemCount, couponItems);
      const status = selected ? `Applied · Save ${formatPrice(discount)}` : reason || coupon.description;
      const buttonText = selected ? "Remove" : reason ? "Not eligible" : "Apply";
      return `<article class="coupon-option${selected ? " coupon-option-applied" : ""}"><div><strong>${coupon.title}</strong><span class="coupon-code">${coupon.code}</span><small>${status}</small></div><button type="button" data-coupon-code="${coupon.code}"${reason && !selected ? " disabled" : ""}>${buttonText}</button></article>`;
    }).join("");
  }
  const discountRow = document.querySelector(".summary-discount");
  if (discountRow) {
    discountRow.hidden = discount === 0;
    document.querySelector(".summary-discount-value").textContent =
      `−${formatPrice(discount)}${selectedCouponCode ? ` · ${selectedCouponCode}` : ""}`;
  }
  if (!itemCount) {
    target.innerHTML = `<div class="checkout-empty"><span>✿</span><p>Your bag is taking a little nap.</p><a href="shop.html">Browse the little things →</a></div>`;
    document.querySelector(".place-order")?.setAttribute("disabled", "disabled");
    document.querySelector(".summary-subtotal").textContent = formatPrice(0);
    document.querySelector(".summary-grand-total").textContent = formatPrice(0);
    document.querySelector(".summary-shipping").textContent = "Calculated at next step";
    return;
  }
  document.querySelector(".place-order")?.removeAttribute("disabled");
  target.innerHTML = items.map((item) => {
    const product = getProduct(item.id);
    const wrapped = giftWrapProductIds.has(item.id);
    return `<article class="checkout-item"><div class="checkout-line"><div class="checkout-line-image"><img src="${imageUrl(product.image, 190)}" alt="" loading="lazy"><span>${item.qty}</span></div><div class="checkout-line-name"><strong>${product.name}</strong><small>${product.color}</small></div><strong>${formatPrice(product.price * item.qty)}</strong></div><label class="checkout-item-gift-wrap"><input type="checkbox" data-gift-wrap-product="${escapeHtml(item.id)}"${wrapped ? " checked" : ""}><span>Gift wrap · ${formatPrice(giftWrapPrice)} each</span></label></article>`;
  }).join("");
  const shipping = subtotal > 599 ? 0 : 29;
  document.querySelector(".summary-subtotal").textContent = formatPrice(subtotal);
  document.querySelector(".summary-shipping").textContent = shipping === 0 ? "On us ♡" : formatPrice(shipping);
  document.querySelector(".summary-grand-total").textContent =
    formatPrice(subtotal - discount + shipping + giftWrapFee);
}

function updateGiftWrapUrl({ navigate = false } = {}) {
  const url = new URL(navigate ? "order.html" : window.location.href, window.location.href);
  url.searchParams.set("giftWrap", giftWrapProductIds.size ? "1" : "0");
  url.searchParams.delete("giftWrapItem");
  giftWrapProductIds.forEach((id) => url.searchParams.append("giftWrapItem", id));
  if (navigate) window.location.assign(url);
  else window.history.replaceState(window.history.state, "", url);
}

function addToCart(id) {
  const result = cartStore.add(id);
  if (result === "limit") {
    showToast("That little favorite is already at the maximum quantity.");
    return;
  }
  if (result !== "added") return;
  renderCart();
  showToast(`${getProduct(id).name} is in your bag ♡`);
  document.querySelector(".bag-button")?.classList.add("bag-bump");
  window.setTimeout(() => document.querySelector(".bag-button")?.classList.remove("bag-bump"), 420);
}

function changeQuantity(id, change) {
  if (cartStore.changeQuantity(id, change)) renderCart();
}

function openCart() {
  document.querySelector(".cart-drawer")?.classList.add("drawer-open");
  document.querySelector(".drawer-scrim")?.classList.add("scrim-visible");
  document.querySelector(".cart-drawer")?.setAttribute("aria-hidden", "false");
  document.body.classList.add("no-scroll");
}

function closeCart() {
  document.querySelector(".cart-drawer")?.classList.remove("drawer-open");
  document.querySelector(".drawer-scrim")?.classList.remove("scrim-visible");
  document.querySelector(".cart-drawer")?.setAttribute("aria-hidden", "true");
  document.body.classList.remove("no-scroll");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>\"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function loadProductReviews(productId, offset = 0) {
  const response = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews?offset=${offset}`, { headers: { Accept: "application/json" } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Unable to load reviews.");
  return body;
}

function renderProductReview(review) {
  const photos = (review.photos || []).map((photo) => `
    <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.altText || "Customer product photo")}" loading="lazy">
  `).join("");
  const date = new Date(review.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" });
  return `<article class="review-card">
    <div class="review-card-head"><strong>${escapeHtml(review.customerName || "Verified customer")}</strong><span aria-label="${review.rating} out of 5 stars">${"★".repeat(Number(review.rating))}</span></div>
    ${review.reviewTitle ? `<h4>${escapeHtml(review.reviewTitle)}</h4>` : ""}
    ${review.reviewText ? `<p>${escapeHtml(review.reviewText)}</p>` : ""}
    ${photos ? `<div class="review-card-photos">${photos}</div>` : ""}
    <div class="review-card-meta"><time datetime="${escapeHtml(new Date(review.createdAt).toISOString())}">${escapeHtml(date)}</time><span>Verified purchase</span></div>
  </article>`;
}

async function showProduct(id) {
  const product = getProduct(id);
  const dialog = document.querySelector(".product-dialog");
  if (!product || !dialog) return;
  let reviewData;
  try {
    reviewData = await loadProductReviews(product.id);
  } catch (error) {
    showToast(error.message || "Unable to load product reviews.");
    return;
  }
  const summary = reviewData.summary || { totalReviews: 0, averageRating: 0 };
  const reviewCount = Number(summary.totalReviews) || 0;
  const averageRating = Number(summary.averageRating) || 0;
  const ratingDistribution = (summary.ratingDistribution || []).slice().reverse().map(({ rating, count }) => `
    <div class="review-distribution-row"><span>${rating} ★</span><meter min="0" max="${Math.max(reviewCount, 1)}" value="${Number(count) || 0}" aria-label="${count} ${rating}-star reviews"></meter><span>${Number(count) || 0}</span></div>
  `).join("");
  const reviewCards = (reviewData.reviews || []).map(renderProductReview).join("")
    || '<p class="empty-review-copy">Be the first to share your experience.</p>';
  const moreReviews = reviewData.hasMore
    ? `<button class="button button-outline review-load-more" type="button" data-load-product-reviews="${escapeHtml(product.id)}" data-review-offset="${(reviewData.reviews || []).length}">See more reviews</button>`
    : "";
  dialog.querySelector(".dialog-content").innerHTML = `<div class="dialog-image"><img src="${imageUrl(product.image, 900)}" alt="${escapeHtml(product.alt)}"></div><div class="dialog-product-copy"><p class="eyebrow">${escapeHtml(product.category)} · made slowly</p><h2>${escapeHtml(product.name)}</h2><strong class="dialog-price">${formatPrice(product.price)}</strong><div class="product-reviews" aria-label="${averageRating.toFixed(1)} out of 5, ${reviewCount} reviews"><span class="review-stars" aria-hidden="true">★★★★★</span><span>${averageRating.toFixed(1)} · ${reviewCount} ${reviewCount === 1 ? "review" : "reviews"}</span></div><p>${escapeHtml(product.description)}</p><div class="dialog-color"><span>Color</span><strong>${escapeHtml(product.color)}</strong></div><button class="button button-primary dialog-add" type="button" data-add="${escapeHtml(product.id)}">Add to bag <span>→</span></button><small>Made with love. Ships with care.</small><section class="featured-reviews" aria-label="Customer reviews"><h3>Customer reviews</h3><div class="review-distribution">${ratingDistribution}</div><div class="product-review-list" data-product-review-list>${reviewCards}</div>${moreReviews}</section></div>`;
  dialog.showModal();
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-load-product-reviews]");
  if (!button) return;
  button.disabled = true;
  try {
    const result = await loadProductReviews(button.dataset.loadProductReviews, Number(button.dataset.reviewOffset) || 0);
    const list = button.closest(".featured-reviews").querySelector("[data-product-review-list]");
    list.insertAdjacentHTML("beforeend", (result.reviews || []).map(renderProductReview).join(""));
    button.dataset.reviewOffset = String(Number(button.dataset.reviewOffset) + result.reviews.length);
    if (!result.hasMore) button.remove();
    else button.disabled = false;
  } catch (error) {
    showToast(error.message || "Unable to load more reviews.");
    button.disabled = false;
  }
});

async function renderConfirmation() {
  const card = document.querySelector(".confirmation-card");
  if (!card?.querySelector(".order-number")) return;
  let order = readStorage(orderStorageKey, null);
  if (order?.payment === "UPI (paid)") {
    if (!order.paymentProof) {
      showUnverifiedConfirmation(card);
      return;
    }
    try {
      const verified = await postJson("/api/payments/razorpay/confirm", order.paymentProof);
      order = { ...verified.order, notificationSent: order.notificationSent, paymentProof: order.paymentProof };
      try {
        localStorage.setItem(orderStorageKey, JSON.stringify(order));
      } catch (error) {
        console.error("Unable to update the verified Meow.Cro order in browser storage.", error);
      }
    } catch (error) {
      console.error("Unable to confirm the Razorpay payment.", error);
      showUnverifiedConfirmation(card);
      return;
    }
  }
  if (!order) {
    card.innerHTML = `<div class="confirmation-flower">✿</div><p class="eyebrow">A little mix-up</p><h1>No order <em>just yet.</em></h1><p class="confirmation-lede">We couldn't find an order in this browser. Your bag is still here if you'd like to pick up where you left off.</p><a class="button button-primary" href="shop.html">Visit the little shop <span>→</span></a>`;
    return;
  }
  const paymentVerified = order.payment === "UPI (paid)" || order.paymentStatus === "Paid";
  const codAccepted = order.paymentMethod === "COD" && Boolean(order.id) && order.status === "Order Placed";
  if (!paymentVerified && !codAccepted) {
    showUnverifiedConfirmation(card);
    return;
  }
  document.title = "Order received — Meow.Cro";
  card.querySelector(".eyebrow").textContent = "Order received";
  const heading = card.querySelector("h1");
  heading.replaceChildren(document.createTextNode("Your order is "), document.createElement("em"));
  heading.querySelector("em").textContent = "in!";
  const lede = card.querySelector(".confirmation-lede");
  lede.replaceChildren(document.createTextNode("Thank you, "), document.createElement("strong"), document.createTextNode("! Your order has been placed."));
  lede.querySelector("strong").textContent = order.name;
  card.querySelector(".order-number").textContent = order.number;
  card.querySelector(".confirmation-date").textContent = new Date(order.createdAt || Date.now()).toLocaleDateString("en-IN", { dateStyle: "medium" });
  card.querySelector(".confirmation-email").textContent = order.email || "";
  card.querySelector(".confirmation-address").textContent = `${order.address}, ${order.city} ${order.pin}`;
  card.querySelector(".confirmation-payment").textContent = order.paymentMethod || "UPI";
  card.querySelector(".confirmation-payment-status").textContent = order.paymentStatus || "Paid";
  card.querySelector(".confirmation-status").textContent = order.status || "Order Confirmed";
  card.querySelector(".confirmation-total").textContent = formatPrice(order.total);
  const items = card.querySelector(".confirmation-items");
  const giftWrapFee = Number(order.giftWrapFee) || (order.items || []).reduce(
    (total, item) => total + (item.giftWrap ? Number(item.qty) * giftWrapPrice : 0),
    0
  );
  items.innerHTML = `<p class="eyebrow">Your little bundle</p>${(order.items || []).map((item) => `<div><span>${escapeHtml(item.name)} × ${Number(item.qty)}${item.giftWrap ? `<small>Gift wrapped · ${formatPrice(giftWrapPrice)} each</small>` : ""}</span><strong>${formatPrice(Number(item.unitPrice) * Number(item.qty))}</strong></div>`).join("")}${giftWrapFee ? `<div><span>Gift wrap</span><strong>${formatPrice(giftWrapFee)}</strong></div>` : ""}`;
  items.hidden = !(order.items || []).length;
  const track = card.querySelector(".confirmation-track");
  track.href = order.id ? `account.html?order=${encodeURIComponent(order.id)}` : "account.html";
  card.querySelector(".confirmation-actions").hidden = false;
  card.querySelector(".confirmation-shop").hidden = true;
  const note = card.querySelector(".confirmation-note");
  note.textContent = order.notificationSent === false
    ? `Your order is saved. We couldn't send the confirmation email just now, but your order number is saved above.`
    : codAccepted
      ? "Your cash-on-delivery order is saved. We’ll send you updates as it’s prepared."
      : "Your payment has been received and verified by Razorpay.";
}

function showUnverifiedConfirmation(card) {
  card.innerHTML = `<div class="confirmation-flower">✿</div><p class="eyebrow">Payment check</p><h1>We couldn't confirm <em>just yet.</em></h1><p class="confirmation-lede">This page only confirms UPI orders after Razorpay reports a captured payment. Please refresh to check again. If your UPI app shows a debit, don't pay again—contact us with your payment reference.</p><a class="button button-primary" href="contact.html">Contact the studio <span>→</span></a>`;
}

function initializeShop() {
  const search = new URLSearchParams(window.location.search).get("search") || "";
  let selectedFilter = "All";
  const sort = document.querySelector("#sort-products");
  renderProducts(selectedFilter, sort?.value || "popular", search);
  if (search) {
    document.querySelector(".shop-masthead h1").textContent = `A little search for “${search}”.`;
    document.querySelector(".shop-masthead > div > p:last-child").textContent = `Here are the little things we found for “${search}”.`;
  }
  document.querySelectorAll(".filter-chip").forEach((button) => button.addEventListener("click", () => {
    selectedFilter = button.dataset.filter;
    document.querySelectorAll(".filter-chip").forEach((chip) => chip.classList.toggle("active", chip === button));
    renderProducts(selectedFilter, sort?.value || "popular", search);
  }));
  sort?.addEventListener("change", () => renderProducts(selectedFilter, sort.value, search));
}

function initializeCheckout() {
  const form = document.querySelector("#checkout-form");
  const submitButton = form?.querySelector('[type="submit"]');
  if (form && tabSessionId) {
    fetch("/api/account/me", { headers: tabSessionHeaders({ Accept: "application/json" }) })
      .then(async (response) => response.ok ? response.json() : null)
      .then((profile) => {
        if (!profile?.customer) return;
        const fields = form.elements;
        fields.name.value = profile.customer.name;
        fields.email.value = profile.customer.email;
        fields.phone.value = profile.customer.phone;
      })
      .catch((error) => console.error("Unable to load signed-in checkout details.", error));
  }
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!cartStore.quantity()) {
      showToast("Your bag is empty. Find a little something first.");
      return;
    }
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form).entries());
    const originalButtonText = submitButton.innerHTML;
    submitButton.disabled = true;
    submitButton.textContent = "Opening secure payment…";
    let paymentCallbackReceived = false;
    let paymentReference = "";
    try {
      const paymentOrder = await postJson("/api/payments/razorpay/orders", {
        ...values,
        couponCode: selectedCouponCode,
        giftWrapProductIds: [...giftWrapProductIds],
        items: cartStore.items.map(({ id, qty }) => ({ id, qty }))
      });
      await loadRazorpayCheckout();
      const paymentResult = await new Promise((resolve, reject) => {
        const checkout = new window.Razorpay({
          key: paymentOrder.keyId,
          amount: paymentOrder.amount,
          currency: paymentOrder.currency,
          name: "Meow.Cro",
          description: "Handmade crochet order",
          order_id: paymentOrder.orderId,
          prefill: { name: values.name, email: values.email, contact: values.phone },
          method: { upi: true, card: false, netbanking: false, wallet: false, emi: false, paylater: false },
          theme: { color: "#b85f48" },
          handler: async (details) => {
            paymentCallbackReceived = true;
            paymentReference = details.razorpay_payment_id || "";
            try {
              const verified = await postJson("/api/payments/razorpay/verify", {
                ...details,
                verificationToken: paymentOrder.verificationToken
              });
              resolve({ verified, details });
            } catch (error) {
              reject(error);
            }
          },
          modal: { ondismiss: () => reject(new Error("Payment was not confirmed. Your bag is still here.")) }
        });
        checkout.on("payment.failed", (result) => {
          reject(new Error(result.error?.description || "Payment wasn't completed. Your bag is still here."));
        });
        checkout.open();
      });
      const order = {
        ...paymentResult.verified.order,
        notificationSent: paymentResult.verified.notificationSent,
        paymentProof: {
          razorpay_order_id: paymentResult.details.razorpay_order_id,
          razorpay_payment_id: paymentResult.details.razorpay_payment_id,
          razorpay_signature: paymentResult.details.razorpay_signature,
          verificationToken: paymentOrder.verificationToken
        }
      };
      try {
        localStorage.setItem(orderStorageKey, JSON.stringify(order));
      } catch (error) {
        console.error("Unable to save the verified Meow.Cro order.", error);
        showToast("Payment received, but this browser couldn't save your receipt. Please contact the studio with your payment reference.");
        submitButton.disabled = false;
        submitButton.innerHTML = originalButtonText;
        return;
      }
      try {
        cartStore.clear();
      } catch (error) {
        console.error("Unable to clear your bag after confirmed payment.", error);
      }
      window.location.assign("confirmation.html");
    } catch (error) {
      console.error("Unable to complete Razorpay checkout.", error);
      showToast(paymentCallbackReceived
        ? `We couldn't verify payment${paymentReference ? ` ${paymentReference}` : ""}. If your UPI app shows a debit, don't pay again—contact the studio.`
        : error.message);
      submitButton.disabled = false;
      submitButton.innerHTML = originalButtonText;
    }
    return;
  });
}

function initializeGiftWrapPrompt() {
  const dialog = document.createElement("dialog");
  dialog.className = "gift-wrap-dialog";
  dialog.setAttribute("aria-labelledby", "gift-wrap-title");
  dialog.setAttribute("aria-describedby", "gift-wrap-description");
  dialog.innerHTML = `
    <p class="eyebrow">A little finishing touch</p>
    <h2 id="gift-wrap-title">Make it <em>gift-ready?</em></h2>
    <p id="gift-wrap-description">Add a special gift wrap to each product for ₹${giftWrapPrice} each.</p>
    <button class="button button-primary gift-wrap-continue" type="button" data-gift-wrap-choice="yes">Continue <span>→</span></button>
    <button class="gift-wrap-skip" type="button" data-gift-wrap-choice="no">Skip gift wrap</button>
  `;
  document.body.append(dialog);
}

function initializeCustomRequest() {
  const form = document.querySelector("#custom-request-form");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const formData = new FormData(form);
    const photo = formData.get("photo");
    const values = Object.fromEntries(formData.entries());
    delete values.photo;
    if (photo instanceof File && photo.size > 5 * 1024 * 1024) {
      showToast("Your photo must be 5 MB or smaller.");
      return;
    }
    if (photo instanceof File && photo.size > 0 && !["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
      showToast("Please choose a JPG, PNG, or WebP photo.");
      return;
    }

    const submitButton = form.querySelector('[type="submit"]');
    const originalButtonText = submitButton.innerHTML;
    try {
      sessionStorage.setItem("crosia-custom-request", JSON.stringify(values));
    } catch (error) {
      console.warn("Unable to save custom request details in this browser; continuing with the request.", error);
    }

    submitButton.disabled = true;
    submitButton.textContent = "Sending your request…";
    let savedRequest;
    try {
      const request = { ...values };
      if (photo instanceof File && photo.size > 0) {
        request.photo = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.addEventListener("load", () => resolve(reader.result));
          reader.addEventListener("error", () => reject(new Error("We couldn't read your photo. Please try another image.")));
          reader.readAsDataURL(photo);
        });
      }
      savedRequest = await postEmail("/api/custom-requests", request);
      try {
        sessionStorage.setItem("crosia-custom-request-result", JSON.stringify({
          requestId: savedRequest.requestId,
          notificationSent: savedRequest.notificationSent
        }));
      } catch (error) {
        console.warn("Unable to save the custom request receipt in this browser.", error);
      }
    } catch (error) {
      console.error("Unable to email your custom request.", error);
      showToast(error.message);
      submitButton.disabled = false;
      submitButton.innerHTML = originalButtonText;
      return;
    }
    window.location.assign(`request-confirmation.html?request=${encodeURIComponent(savedRequest.requestId)}`);
  });
}

function initializeCustomRequestConfirmation() {
  const card = document.querySelector("#custom-request-confirmation");
  if (!card) return;

  const showUnavailableRequest = (message) => {
    card.querySelector(".eyebrow").textContent = "Request details";
    card.querySelector("h1").textContent = "Let's start again.";
    card.querySelector(".confirmation-lede").textContent = message;
    card.querySelector(".custom-confirmation-details").hidden = true;
    card.querySelector(".confirmation-note").hidden = true;
  };

  let values;
  try {
    values = JSON.parse(sessionStorage.getItem("crosia-custom-request") || "null");
  } catch (error) {
    console.error("Unable to read your custom request.", error);
    showUnavailableRequest("We couldn't load your request details. Please go back and try again, or email us directly.");
    return;
  }
  if (!values) {
    const requestId = new URLSearchParams(window.location.search).get("request") || "";
    if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(requestId)) {
      card.querySelector(".eyebrow").textContent = "Request saved";
      card.querySelector("h1").textContent = "Your idea is ready.";
      card.querySelector(".confirmation-lede").textContent = `Your custom request (${requestId}) is saved with our studio.`;
      card.querySelector(".custom-confirmation-details").hidden = true;
      return;
    }
    showUnavailableRequest("We couldn't find your request details. Please start again, or email us directly.");
    return;
  }

  let result = null;
  try {
    result = JSON.parse(sessionStorage.getItem("crosia-custom-request-result") || "null");
  } catch (error) {
    console.warn("Unable to read the custom request receipt.", error);
  }
  card.querySelector(".custom-confirmation-name").textContent = values.name;
  card.querySelector(".custom-confirmation-email").textContent = values.email;
  card.querySelector(".custom-confirmation-whatsapp").textContent = values.whatsapp;
  card.querySelector(".confirmation-lede").textContent =
    `Thanks, ${values.name}! Your request${result?.requestId ? ` (${result.requestId})` : ""} is saved with our studio.`;
  if (result?.notificationSent === false) {
    card.querySelector(".confirmation-note").textContent =
      "We couldn't send the studio's email alert, but your request is safely saved and will be reviewed.";
  }
}

function initializeSearch() {
  const panel = document.querySelector(".search-panel");
  document.querySelector(".search-toggle")?.addEventListener("click", () => {
    const opening = panel?.getAttribute("aria-hidden") !== "false";
    panel?.setAttribute("aria-hidden", String(!opening));
    panel?.classList.toggle("search-visible", opening);
    if (opening) panel?.querySelector("input")?.focus();
  });
  document.querySelector(".search-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get("query") || event.currentTarget.querySelector("input").value;
    const value = String(query).trim();
    if (value) window.location.assign(`shop.html?search=${encodeURIComponent(value)}`);
  });
  document.querySelector("#site-search")?.setAttribute("name", "query");
}

function initializeApp() {
  renderCart();
  initializeGiftWrapPrompt();
  renderConfirmation();
  initializeHomePosterCarousel();
  if (document.querySelector("[data-products]")) initializeShop();
  initializeCheckout();
  initializeCustomRequest();
  initializeCustomRequestConfirmation();
  initializeSearch();
  initializeEmailForm("#contact-form", "/api/contact", "Thanks for your note! The studio will get back to you.");
  initializeEmailForm(
    ".newsletter-form",
    "/api/newsletter",
    "Thanks! Your signup request has been sent to the studio ♡",
    (form) => ({ email: form.querySelector('input[type="email"]').value })
  );
  observeReveals();

  document.addEventListener("change", (event) => {
    const giftWrapToggle = event.target.closest("[data-gift-wrap-product]");
    if (!giftWrapToggle) return;
    if (giftWrapToggle.checked) giftWrapProductIds.add(giftWrapToggle.dataset.giftWrapProduct);
    else giftWrapProductIds.delete(giftWrapToggle.dataset.giftWrapProduct);
    updateGiftWrapUrl();
    renderCheckoutSummary();
  });

  document.addEventListener("click", (event) => {
    const giftWrapChoice = event.target.closest("[data-gift-wrap-choice]");
    if (giftWrapChoice) {
      giftWrapProductIds = giftWrapChoice.dataset.giftWrapChoice === "yes"
        ? new Set(cartStore.items.map((item) => item.id))
        : new Set();
      updateGiftWrapUrl({ navigate: true });
      return;
    }
    const checkoutLink = event.target.closest(".checkout-link, .floating-checkout");
    if (checkoutLink) {
      event.preventDefault();
      if (!cartStore.quantity()) {
        showToast("Your bag is empty. Find a little something first.");
        return;
      }
      document.querySelector(".gift-wrap-dialog")?.showModal();
      return;
    }
    const couponButton = event.target.closest("[data-coupon-code]");
    if (couponButton) {
      const couponCode = couponButton.dataset.couponCode;
      selectedCouponCode = selectedCouponCode === couponCode ? "" : couponCode;
      renderCart();
      return;
    }
    const add = event.target.closest("[data-add]");
    if (add) {
      addToCart(add.dataset.add);
      document.querySelector(".product-dialog")?.close();
      return;
    }
    const view = event.target.closest("[data-view]");
    if (view) {
      showProduct(view.dataset.view);
      return;
    }
    const quantity = event.target.closest("[data-qty]");
    if (quantity) {
      changeQuantity(quantity.dataset.qty, Number(quantity.dataset.change));
      return;
    }
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      if (cartStore.remove(remove.dataset.remove)) renderCart();
      return;
    }
    if (event.target.closest(".bag-button")) openCart();
    if (event.target.closest(".drawer-close") || event.target.classList.contains("drawer-scrim")) closeCart();
    if (event.target.closest(".dialog-close")) document.querySelector(".product-dialog")?.close();
  });

  document.querySelector(".product-dialog")?.addEventListener("click", (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeCart();
  });
  document.querySelector(".menu-toggle")?.addEventListener("click", (event) => {
    const button = event.currentTarget;
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.querySelector(".main-nav")?.classList.toggle("nav-open", open);
  });
  const parallax = document.querySelector("[data-parallax]");
  if (parallax && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let scheduled = false;
    window.addEventListener("scroll", () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        parallax.style.setProperty("--parallax-y", `${Math.min(window.scrollY * Number(parallax.dataset.parallax), 58)}px`);
        scheduled = false;
      });
    }, { passive: true });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp, { once: true });
} else {
  initializeApp();
}
