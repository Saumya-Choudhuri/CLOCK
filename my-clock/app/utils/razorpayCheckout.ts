export type RazorpayCheckoutPayload = {
  uid: string;
  email?: string | null;
  username?: string;
};

export type RazorpayOrderData = {
  orderId: string;
  keyId: string;
  amount: number;
  currency: string;
  userEmail?: string;
  userName?: string;
};

export type RazorpayVerifyPayload = {
  paymentId: string;
  orderId: string;
  signature: string;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function startRazorpayCheckout(
  payload: RazorpayCheckoutPayload
): Promise<RazorpayOrderData> {
  const response = await fetch("/api/razorpay/create-order", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || "Unable to start Razorpay checkout.");
  }

  if (!data?.orderId || !data?.keyId) {
    throw new Error("Razorpay order creation failed.");
  }

  return {
    orderId: data.orderId,
    keyId: data.keyId,
    amount: data.amount,
    currency: data.currency,
    userEmail: data.userEmail,
    userName: data.userName,
  };
}

export async function verifyRazorpayPayment({
  paymentId,
  orderId,
  signature,
}: RazorpayVerifyPayload): Promise<{ paid: boolean; orderId: string; paymentId: string }> {
  const response = await fetch("/api/razorpay/verify-payment", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      razorpay_payment_id: paymentId,
      razorpay_order_id: orderId,
      razorpay_signature: signature,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.paid) {
    throw new Error(data?.error || "Payment verification failed.");
  }

  return {
    paid: true,
    orderId: data.orderId,
    paymentId: data.paymentId,
  };
}
