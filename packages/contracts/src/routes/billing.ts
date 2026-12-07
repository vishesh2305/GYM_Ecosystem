import { z } from "zod";
import { defineRoute } from "../route";

export const invoice = z.object({
  id: z.uuid(),
  kind: z.enum(["invoice", "credit_note"]),
  number: z.string(),
  status: z.enum(["issued", "partially_paid", "paid", "void"]),
  memberId: z.uuid(),
  membershipId: z.uuid().nullable(),
  relatedInvoiceId: z.uuid().nullable(),
  issueDate: z.iso.date(),
  dueDate: z.iso.date(),
  sellerName: z.string(),
  sellerGstin: z.string().nullable(),
  buyerName: z.string(),
  placeOfSupply: z.string().nullable(),
  taxablePaise: z.number().int(),
  cgstPaise: z.number().int(),
  sgstPaise: z.number().int(),
  igstPaise: z.number().int(),
  totalPaise: z.number().int(),
  paidPaise: z.number().int(),
  /** Settled by credit notes, such as the unpaid part of a cancelled membership. Due = total - paid - credited. */
  creditedPaise: z.number().int(),
  lines: z.array(
    z.object({
      description: z.string(),
      sacCode: z.string(),
      taxablePaise: z.number().int(),
      gstRateBps: z.number().int(),
    }),
  ),
});

const memberParams = z.object({ orgId: z.uuid(), memberId: z.uuid() });

export const listMemberInvoices = defineRoute({
  method: "GET",
  path: "/v1/orgs/{orgId}/members/{memberId}/invoices",
  summary: "A member's invoices and credit notes, newest first",
  tag: "billing",
  params: memberParams,
  response: z.array(invoice),
});

export const getInvoice = defineRoute({
  method: "GET",
  path: "/v1/orgs/{orgId}/invoices/{invoiceId}",
  summary: "One invoice or credit note",
  tag: "billing",
  params: z.object({ orgId: z.uuid(), invoiceId: z.uuid() }),
  response: invoice,
});

export const getMemberBalance = defineRoute({
  method: "GET",
  path: "/v1/orgs/{orgId}/members/{memberId}/balance",
  summary: "What a member owes (positive) or has in credit (negative), from the ledger",
  tag: "billing",
  params: memberParams,
  response: z.object({ balancePaise: z.number().int() }),
});

export const payment = z.object({
  id: z.uuid(),
  invoiceId: z.uuid(),
  method: z.enum(["cash", "upi_qr", "card_terminal", "online", "autopay"]),
  status: z.enum(["pending", "captured", "failed"]),
  amountPaise: z.number().int(),
  refundedPaise: z.number().int(),
  reference: z.string().nullable(),
  capturedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

const invoiceParams = z.object({ orgId: z.uuid(), invoiceId: z.uuid() });

export const recordPayment = defineRoute({
  method: "POST",
  path: "/v1/orgs/{orgId}/invoices/{invoiceId}/payments",
  summary:
    "Record money received at the desk (cash, UPI to the gym's QR, card machine). Needs an Idempotency-Key.",
  tag: "billing",
  params: invoiceParams,
  body: z.object({
    method: z.enum(["cash", "upi_qr", "card_terminal"]),
    amountPaise: z.number().int().min(1).max(1_000_000_000),
    reference: z.string().trim().max(100).optional(),
  }),
  response: payment,
  status: 201,
});

export const listInvoicePayments = defineRoute({
  method: "GET",
  path: "/v1/orgs/{orgId}/invoices/{invoiceId}/payments",
  summary: "Payments made against an invoice",
  tag: "billing",
  params: invoiceParams,
  response: z.array(payment),
});

const checkoutOrder = z.object({
  paymentId: z.uuid(),
  gateway: z.enum(["fake", "razorpay"]),
  keyId: z.string(),
  orderId: z.string(),
  amountPaise: z.number().int(),
  currency: z.literal("INR"),
  notes: z.record(z.string(), z.string()),
});

export const startOnlinePayment = defineRoute({
  method: "POST",
  path: "/v1/orgs/{orgId}/invoices/{invoiceId}/pay-online",
  summary:
    "Create a payment-gateway order for what is due on an invoice (opened in the app's checkout)",
  tag: "billing",
  params: invoiceParams,
  response: checkoutOrder,
  status: 201,
});

export const autopayMandate = z.object({
  id: z.uuid(),
  memberId: z.uuid(),
  status: z.enum(["pending", "active", "cancelled", "failed"]),
  maxAmountPaise: z.number().int(),
  confirmedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const startAutopay = defineRoute({
  method: "POST",
  path: "/v1/orgs/{orgId}/invoices/{invoiceId}/pay-autopay",
  summary:
    "Pay what is due on an invoice and set up UPI AutoPay for the member's renewals (opened in the app's checkout)",
  tag: "billing",
  params: invoiceParams,
  response: checkoutOrder.extend({
    mandateId: z.uuid(),
    customerId: z.string(),
    maxAmountPaise: z.number().int(),
    recurring: z.literal(true),
  }),
  status: 201,
});

export const getAutopay = defineRoute({
  method: "GET",
  path: "/v1/orgs/{orgId}/members/{memberId}/autopay",
  summary: "The member's current UPI AutoPay (404 when they have none)",
  tag: "billing",
  params: memberParams,
  response: autopayMandate,
});

export const cancelAutopay = defineRoute({
  method: "DELETE",
  path: "/v1/orgs/{orgId}/members/{memberId}/autopay",
  summary: "Turn off the member's UPI AutoPay",
  tag: "billing",
  params: memberParams,
  response: z.undefined(),
  status: 204,
});

export const razorpayWebhook = defineRoute({
  method: "POST",
  path: "/v1/webhooks/razorpay",
  summary: "Razorpay payment events (signature-checked; not for apps)",
  tag: "webhooks",
  body: z.unknown(),
  response: z.object({ received: z.literal(true) }),
});

export const refundPayment = defineRoute({
  method: "POST",
  path: "/v1/orgs/{orgId}/payments/{paymentId}/refunds",
  summary:
    "Give money back from a payment (owner or manager). Online payments are refunded through the gateway.",
  tag: "billing",
  params: z.object({ orgId: z.uuid(), paymentId: z.uuid() }),
  body: z.object({
    amountPaise: z.number().int().min(1).max(1_000_000_000),
    reason: z.string().trim().min(2).max(200),
  }),
  response: z.object({
    id: z.uuid(),
    paymentId: z.uuid(),
    amountPaise: z.number().int(),
    gatewayRefundId: z.string().nullable(),
    payment,
  }),
  status: 201,
});

export const getInvoicePdf = defineRoute({
  method: "GET",
  path: "/v1/orgs/{orgId}/invoices/{invoiceId}/pdf",
  summary: "Printable PDF of an invoice or credit note (application/pdf)",
  tag: "billing",
  params: z.object({ orgId: z.uuid(), invoiceId: z.uuid() }),
  response: z.unknown(),
});

// The member's own money at one gym (member app). Same shapes as the staff routes above.
const myGymParams = z.object({ orgId: z.uuid() });
const myInvoiceParams = z.object({ orgId: z.uuid(), invoiceId: z.uuid() });

export const listMyInvoices = defineRoute({
  method: "GET",
  path: "/v1/me/gyms/{orgId}/invoices",
  summary: "My invoices and credit notes at this gym, newest first",
  tag: "me",
  params: myGymParams,
  response: z.array(invoice),
});

export const getMyBalance = defineRoute({
  method: "GET",
  path: "/v1/me/gyms/{orgId}/balance",
  summary: "What I owe this gym (positive) or have in credit (negative)",
  tag: "me",
  params: myGymParams,
  response: z.object({ balancePaise: z.number().int() }),
});

export const getMyInvoicePdf = defineRoute({
  method: "GET",
  path: "/v1/me/gyms/{orgId}/invoices/{invoiceId}/pdf",
  summary: "Printable PDF of my invoice or credit note (application/pdf)",
  tag: "me",
  params: myInvoiceParams,
  response: z.unknown(),
});

export const payMyInvoiceOnline = defineRoute({
  method: "POST",
  path: "/v1/me/gyms/{orgId}/invoices/{invoiceId}/pay-online",
  summary:
    "Pay what is due on my invoice: returns the payment-gateway order to open in the app's checkout",
  tag: "me",
  params: myInvoiceParams,
  response: checkoutOrder,
  status: 201,
});

export const payMyInvoiceWithAutopay = defineRoute({
  method: "POST",
  path: "/v1/me/gyms/{orgId}/invoices/{invoiceId}/pay-autopay",
  summary:
    "Pay what is due on my invoice and set up UPI AutoPay for my renewals (opened in the app's checkout)",
  tag: "me",
  params: myInvoiceParams,
  response: startAutopay.response,
  status: 201,
});

export const getMyAutopay = defineRoute({
  method: "GET",
  path: "/v1/me/gyms/{orgId}/autopay",
  summary: "My UPI AutoPay at this gym (404 when I have none)",
  tag: "me",
  params: myGymParams,
  response: autopayMandate,
});

export const cancelMyAutopay = defineRoute({
  method: "DELETE",
  path: "/v1/me/gyms/{orgId}/autopay",
  summary: "Turn off my UPI AutoPay at this gym",
  tag: "me",
  params: myGymParams,
  response: z.undefined(),
  status: 204,
});
