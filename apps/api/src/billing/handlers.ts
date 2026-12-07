import {
  membershipCancelled,
  membershipCreated,
  membershipPlanChanged,
} from "../membership/events";
import { defineHandler, requireTenant } from "../platform/events";
import {
  issueCancellationCreditNote,
  issueMembershipInvoice,
  issuePlanChangeCreditNote,
} from "./invoicing";

export const invoiceMembershipSale = defineHandler({
  name: "billing.invoice-membership-sale",
  event: membershipCreated,
  async handle(sale, { tx, event }) {
    await issueMembershipInvoice(tx, requireTenant(event), sale);
  },
});

export const creditNoteForPlanChange = defineHandler({
  name: "billing.credit-note-for-plan-change",
  event: membershipPlanChanged,
  async handle(change, { tx, event }) {
    await issuePlanChangeCreditNote(tx, requireTenant(event), change);
  },
});

export const creditNoteForCancellation = defineHandler({
  name: "billing.credit-note-for-cancellation",
  event: membershipCancelled,
  async handle(cancellation, { tx, event }) {
    await issueCancellationCreditNote(tx, requireTenant(event), cancellation);
  },
});
