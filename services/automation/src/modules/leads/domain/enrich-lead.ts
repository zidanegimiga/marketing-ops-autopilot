import { normaliseEmail, normaliseKenyanPhone } from "./contact-details.ts";
import { isReachable, type Lead, withFlag } from "./lead.ts";
import { resolveArea, type ServiceAreaDirectory } from "./service-area.ts";

export type RejectionReason = "test_submission" | "no_contact_details";

export type EnrichmentOutcome =
  | { readonly status: "accepted"; readonly lead: Lead }
  | { readonly status: "rejected"; readonly reason: RejectionReason; readonly lead: Lead };

type Next = (lead: Lead) => EnrichmentOutcome;

// A link in the enrichment chain: change the lead and pass it to next, or
// stop the chain by returning an outcome without calling next.
export type EnrichmentHandler = (lead: Lead, next: Next) => EnrichmentOutcome;

const testMessage = /^(test|testing|this is a test)\b/i;

export const screenTestSubmissions: EnrichmentHandler = (lead, next) =>
  testMessage.test(lead.message.trim()) || lead.name?.trim().toLowerCase() === "test"
    ? { status: "rejected", reason: "test_submission", lead }
    : next(lead);

export const normaliseContact: EnrichmentHandler = (lead, next) => {
  let current = lead;
  if (lead.phone !== null) {
    const phone = normaliseKenyanPhone(lead.phone);
    current =
      phone === null ? withFlag({ ...current, phone }, "phone_unreadable") : { ...current, phone };
  }
  if (lead.email !== null) {
    const email = normaliseEmail(lead.email);
    current =
      email === null ? withFlag({ ...current, email }, "email_unreadable") : { ...current, email };
  }
  return next(current);
};

export const requireContact: EnrichmentHandler = (lead, next) =>
  isReachable(lead) ? next(lead) : { status: "rejected", reason: "no_contact_details", lead };

export function resolveServiceArea(directory: ServiceAreaDirectory): EnrichmentHandler {
  return (lead, next) => {
    if (lead.areaText === null || lead.areaText.trim() === "") {
      return next(withFlag(lead, "no_area_given"));
    }
    const area = resolveArea(lead.areaText, directory);
    const flagged =
      area.status === "outside"
        ? withFlag(lead, "outside_service_area")
        : area.status === "unknown"
          ? withFlag(lead, "area_unknown")
          : lead;
    return next({ ...flagged, area });
  };
}

// Runs the handlers in order. A lead that reaches the end is accepted.
export function createEnrichLead(
  handlers: readonly EnrichmentHandler[],
): (lead: Lead) => EnrichmentOutcome {
  const accept: Next = (lead) => ({ status: "accepted", lead });
  const chain = handlers.reduceRight<Next>(
    (next, handler) => (lead) => handler(lead, next),
    accept,
  );
  return chain;
}

export function leadEnrichmentHandlers(directory: ServiceAreaDirectory): EnrichmentHandler[] {
  return [screenTestSubmissions, normaliseContact, requireContact, resolveServiceArea(directory)];
}
