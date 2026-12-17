import { NextResponse } from "next/server";
import crypto from "crypto";
import Razorpay from "razorpay";

export const dynamic = "force-dynamic";

const SUBSCRIPTION_AMOUNT_PAISE = 29900;
const SUBSCRIPTION_CURRENCY = "INR";
const ORDER_ID_RE = /^order_[a-zA-Z0-9]{6,64}$/;
const PAYMENT_ID_RE = /^pay_[a-zA-Z0-9]{6,64}$/;
const HEX_SHA256_RE = /^[a-fA-F0-9]{64}$/;

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_RAZORPAY_KEY_SECRET) {
    return NextResponse.json(
      {
        error:
          "Server security misconfiguration: RAZORPAY_KEY_SECRET must never be prefixed with NEXT_PUBLIC_.",
        paid: false,
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const keyId = (
    process.env.RAZORPAY_KEY_ID ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    ""
  ).trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

  if (!keyId || !keySecret) {
    return NextResponse.json(
      { error: "Razorpay is not configured on the server.", paid: false },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const body = await request.json().catch(() => null);
  const paymentId =
    typeof body?.razorpay_payment_id === "string"
      ? body.razorpay_payment_id.trim()
      : "";
  const orderId =
    typeof body?.razorpay_order_id === "string"
      ? body.razorpay_order_id.trim()
      : "";
  const signature =
    typeof body?.razorpay_signature === "string"
      ? body.razorpay_signature.trim()
      : "";

  if (!paymentId || !orderId || !signature) {
    return NextResponse.json(
      { error: "Missing payment verification details.", paid: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (
    !PAYMENT_ID_RE.test(paymentId) ||
    !ORDER_ID_RE.test(orderId) ||
    !HEX_SHA256_RE.test(signature)
  ) {
    return NextResponse.json(
      { error: "Invalid payment verification payload.", paid: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const generatedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    const expectedBuf = Buffer.from(generatedSignature, "hex");
    const actualBuf = Buffer.from(signature.toLowerCase(), "hex");
    const isSignatureValid =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!isSignatureValid) {
      return NextResponse.json(
        { error: "Invalid payment signature.", paid: false },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const payment = await razorpay.payments.fetch(paymentId);
    const validStatus =
      payment.status === "captured" || payment.status === "authorized";
    const validOrder = payment.order_id === orderId;
    const validAmount = Number(payment.amount) === SUBSCRIPTION_AMOUNT_PAISE;
    const validCurrency = payment.currency === SUBSCRIPTION_CURRENCY;

    if (!validStatus || !validOrder || !validAmount || !validCurrency) {
      return NextResponse.json(
        { error: "Payment status or order amount mismatch.", paid: false },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        paid: true,
        orderId,
        paymentId,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to verify Razorpay payment.", paid: false },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
