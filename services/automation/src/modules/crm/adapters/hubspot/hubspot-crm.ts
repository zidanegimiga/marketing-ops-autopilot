import { z } from "zod";
import { permanentFailure } from "../../../runs/domain/step-failure.ts";
import type { ContactDetails, Crm, DealDetails } from "../../application/crm.ts";
import type { HubspotClient } from "./hubspot-client.ts";

export interface HubspotCrmSettings {
  // The account id in HubSpot links. Without it, deals have no link.
  readonly portalId: string | null;
  readonly pipeline: string;
  readonly dealStage: string;
}

const contactProperties = ["firstname", "lastname", "email", "phone", "city"] as const;

type ContactProperty = (typeof contactProperties)[number];

const searchResultSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      properties: z.record(z.string(), z.string().nullable().optional()),
    }),
  ),
});

const createdSchema = z.object({ id: z.string() });

const associationsSchema = z.object({
  results: z.array(z.object({ toObjectId: z.union([z.string(), z.number()]) })),
});

const dealsSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      properties: z.record(z.string(), z.string().nullable().optional()),
    }),
  ),
});

// The default pipeline's stages; stages from other pipelines show their id.
const stageLabels: Readonly<Record<string, string>> = {
  appointmentscheduled: "Appointment scheduled",
  qualifiedtobuy: "Qualified to buy",
  presentationscheduled: "Presentation scheduled",
  decisionmakerboughtin: "Decision maker bought in",
  contractsent: "Contract sent",
  closedwon: "Closed won",
  closedlost: "Closed lost",
};

// Enough for a reviewer to see the customer's story at a glance.
const dealsShown = 5;

// HubSpot's own id for the deal-to-contact association.
const dealToContact = 3;

export function createHubspotCrm(client: HubspotClient, settings: HubspotCrmSettings): Crm {
  async function searchOne(objectType: "contacts" | "deals", propertyName: string, value: string) {
    const { body } = await client.request("POST", `/crm/v3/objects/${objectType}/search`, {
      filterGroups: [{ filters: [{ propertyName, operator: "EQ", value }] }],
      properties: objectType === "contacts" ? contactProperties : ["autopilot_key"],
      limit: 1,
    });
    return parse(searchResultSchema, body, "search").results[0];
  }

  return {
    name: "hubspot",

    async findOrCreateContact(details) {
      const wanted = toContactProperties(details);
      const existing =
        (details.email === null
          ? undefined
          : await searchOne("contacts", "email", details.email)) ??
        (details.phone === null ? undefined : await searchOne("contacts", "phone", details.phone));

      if (existing !== undefined) {
        const missing = onlyMissing(wanted, existing.properties);
        if (Object.keys(missing).length > 0) {
          await client.request("PATCH", `/crm/v3/objects/contacts/${existing.id}`, {
            properties: missing,
          });
        }
        return { contactId: existing.id, created: false };
      }

      const { status, body } = await client.request(
        "POST",
        "/crm/v3/objects/contacts",
        { properties: { ...wanted, lifecyclestage: "lead" } },
        [409],
      );
      if (status === 409) {
        // Created a moment ago and not yet searchable; HubSpot names its id.
        return { contactId: existingIdFrom(body), created: false };
      }
      return { contactId: parse(createdSchema, body, "contact").id, created: true };
    },

    async createDeal(details) {
      const existing = await searchOne("deals", "autopilot_key", details.idempotencyKey);
      if (existing !== undefined) {
        return { dealId: existing.id, url: dealUrl(existing.id), created: false };
      }
      const { body } = await client.request("POST", "/crm/v3/objects/deals", {
        properties: toDealProperties(details, settings),
        associations: [
          {
            to: { id: details.contactId },
            types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: dealToContact }],
          },
        ],
      });
      const { id } = parse(createdSchema, body, "deal");
      return { dealId: id, url: dealUrl(id), created: true };
    },

    async findCustomer({ email, phone }) {
      const contact =
        (email === null ? undefined : await searchOne("contacts", "email", email)) ??
        (phone === null ? undefined : await searchOne("contacts", "phone", phone));
      if (contact === undefined) {
        return null;
      }
      const { body: associations } = await client.request(
        "GET",
        `/crm/v4/objects/contacts/${contact.id}/associations/deals?limit=100`,
      );
      const dealIds = parse(associationsSchema, associations, "associations").results.map(
        ({ toObjectId }) => String(toObjectId),
      );
      const deals =
        dealIds.length === 0
          ? []
          : parse(
              dealsSchema,
              (
                await client.request("POST", "/crm/v3/objects/deals/batch/read", {
                  properties: ["dealname", "dealstage", "amount", "createdate", "closedate"],
                  inputs: dealIds.map((id) => ({ id })),
                })
              ).body,
              "deals",
            ).results;
      const name = [contact.properties.firstname, contact.properties.lastname]
        .filter((part) => typeof part === "string" && part !== "")
        .join(" ");
      return {
        contactId: contact.id,
        name: name === "" ? null : name,
        url:
          settings.portalId === null
            ? null
            : `https://app.hubspot.com/contacts/${settings.portalId}/record/0-1/${contact.id}`,
        deals: deals
          .map(({ properties }) => ({
            name: properties.dealname ?? "Untitled deal",
            stage: stageLabels[properties.dealstage ?? ""] ?? properties.dealstage ?? "Unknown",
            amount: properties.amount || null,
            createdOn: properties.createdate?.slice(0, 10) ?? null,
            closedOn: properties.closedate?.slice(0, 10) ?? null,
          }))
          .sort((first, second) => (second.createdOn ?? "").localeCompare(first.createdOn ?? ""))
          .slice(0, dealsShown),
      };
    },
  };

  function dealUrl(dealId: string): string | null {
    return settings.portalId === null
      ? null
      : `https://app.hubspot.com/contacts/${settings.portalId}/record/0-3/${dealId}`;
  }
}

function toContactProperties(details: ContactDetails): Partial<Record<ContactProperty, string>> {
  const [firstName = "", ...rest] = (details.name ?? "").trim().split(/\s+/);
  const candidates: Array<[ContactProperty, string | null]> = [
    ["firstname", firstName || null],
    ["lastname", rest.join(" ") || null],
    ["email", details.email],
    ["phone", details.phone],
    ["city", details.area],
  ];
  return Object.fromEntries(candidates.filter(([, value]) => value !== null));
}

// Never overwrites what is already in HubSpot: a rep may have corrected it.
function onlyMissing(
  wanted: Partial<Record<ContactProperty, string>>,
  current: Record<string, string | null | undefined>,
): Partial<Record<ContactProperty, string>> {
  return Object.fromEntries(Object.entries(wanted).filter(([name]) => !current[name])) as Partial<
    Record<ContactProperty, string>
  >;
}

function toDealProperties(details: DealDetails, settings: HubspotCrmSettings) {
  return {
    dealname: details.title,
    pipeline: settings.pipeline,
    dealstage: settings.dealStage,
    autopilot_key: details.idempotencyKey,
    lead_grade: details.grade,
    lead_score: String(details.score),
    lead_service: details.service,
    assigned_rep: details.assignedRep,
  };
}

function existingIdFrom(body: unknown): string {
  const message = z.object({ message: z.string() }).safeParse(body);
  const id = message.success ? /Existing ID: (\d+)/.exec(message.data.message)?.[1] : undefined;
  if (id === undefined) {
    throw permanentFailure("HubSpot reported a duplicate contact without its id");
  }
  return id;
}

function parse<Output>(schema: z.ZodType<Output>, body: unknown, what: string): Output {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw permanentFailure(`HubSpot sent a ${what} answer in an unexpected shape`);
  }
  return parsed.data;
}
