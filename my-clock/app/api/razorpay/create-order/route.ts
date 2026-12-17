import { NextResponse } from "next/server";
import Razorpay from "razorpay";

export const dynamic = "force-dynamic";

const SUBSCRIPTION_AMOUNT_PAISE = 29900; // INR 299.00
const SUBSCRIPTION_CURRENCY = "INR";
const SAFE_UID_RE = /^[a-zA-Z0-9_:@.-]{1,128}$/;

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_RAZORPAY_KEY_SECRET) {
    return NextResponse.json(
      {
        error:
          "Server security misconfiguration: RAZORPAY_KEY_SECRET must never be prefixed with NEXT_PUBLIC_.",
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
      { error: "Razorpay is not configured on the server." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const body = await request.json().catch(() => null);
  const rawUid = typeof body?.uid === "string" ? body.uid.trim() : "";

  if (!rawUid || !SAFE_UID_RE.test(rawUid)) {
    return NextResponse.json(
      { error: "Invalid or missing user identifier." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const safeEmail =
    typeof body?.email === "string" ? body.email.trim().slice(0, 254) : "";
  const safeUsername =
    typeof body?.username === "string" ? body.username.trim().slice(0, 64) : "";

  const razorpay = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });

  try {
    const order = await razorpay.orders.create({
      amount: SUBSCRIPTION_AMOUNT_PAISE,
      currency: SUBSCRIPTION_CURRENCY,
      receipt: `rcpt_${rawUid.slice(0, 15)}_${Date.now()}`,
      notes: {
        uid: rawUid,
        email: safeEmail,
        username: safeUsername,
      },
    });

    if (!order?.id) {
      return NextResponse.json(
        { error: "Razorpay order creation failed." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        orderId: order.id,
        keyId,
        amount: SUBSCRIPTION_AMOUNT_PAISE,
        currency: SUBSCRIPTION_CURRENCY,
        userEmail: safeEmail,
        userName: safeUsername,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to create Razorpay order." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
