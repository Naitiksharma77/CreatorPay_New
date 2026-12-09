require("dotenv").config();

const Razorpay = require("razorpay");

const keyId = process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY;
const keySecret = process.env.RAZORPAY_KEY_SECRET;

const razorpay =
  keyId && keySecret
    ? new Razorpay({
        key_id: keyId,
        key_secret: keySecret
      })
    : (() => {
        console.warn(
          "[AI Studio] Razorpay not configured — using mock payment handler"
        );
        return {
          __isMock: true,
          orders: {
            create: async ({ amount, currency, receipt, notes }) => ({
              id: `order_mock_${Date.now()}`,
              entity: "order",
              amount,
              amount_paid: 0,
              amount_due: amount,
              currency: currency || "INR",
              receipt,
              status: "created",
              notes: notes || {}
            })
          }
        };
      })();

module.exports = razorpay;