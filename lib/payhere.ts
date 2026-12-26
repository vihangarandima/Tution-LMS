import { createHash, timingSafeEqual } from "node:crypto";
const md5 = (s: string) => createHash("md5").update(s).digest("hex").toUpperCase();

export const payhereOn = () => !!(process.env.PAYHERE_MERCHANT_ID && process.env.PAYHERE_MERCHANT_SECRET);
export const payhereUrl = () =>
  `https://${process.env.PAYHERE_SANDBOX === "false" ? "www" : "sandbox"}.payhere.lk/pay/checkout`;

export function checkoutHash(orderId: string, amount: string) {
  return md5(process.env.PAYHERE_MERCHANT_ID! + orderId + amount + "LKR" + md5(process.env.PAYHERE_MERCHANT_SECRET!));
}

/** True only if the notification was signed with our merchant secret. */
export function verifyNotify(f: Record<string, string>) {
  if (!payhereOn() || f.merchant_id !== process.env.PAYHERE_MERCHANT_ID) return false;
  const want = Buffer.from(md5(f.merchant_id + f.order_id + f.payhere_amount + f.payhere_currency + f.status_code + md5(process.env.PAYHERE_MERCHANT_SECRET!)));
  const got = Buffer.from(f.md5sig ?? "");
  return want.length === got.length && timingSafeEqual(want, got);
}
