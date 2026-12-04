import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { createCrm } from "./crm-registry.ts";
import { createEmailSender } from "./email-sender-registry.ts";
import { createPostScheduler } from "./post-scheduler-registry.ts";
import { createTeamChat } from "./team-chat-registry.ts";

const fetch = async () => new Response();
const logger = { info: () => {} } as unknown as FastifyBaseLogger;

describe("CRM registry", () => {
  it.each([
    [{ adapter: "memory" } as const, "memory"],
    [
      {
        adapter: "hubspot",
        accessToken: "test-hubspot-token",
        portalId: null,
        pipeline: "default",
        dealStage: "appointmentscheduled",
        timeoutMilliseconds: 15_000,
      } as const,
      "hubspot",
    ],
  ])("builds the adapter named in the configuration", (configuration, name) => {
    expect(createCrm(configuration, { fetch }).name).toBe(name);
  });
});

describe("team chat registry", () => {
  it.each([
    [{ adapter: "log" } as const, "log"],
    [
      {
        adapter: "slack",
        botToken: "xoxb-test-token",
        channels: { leads: "C0LEADS", marketing: "C0MARKETING", support: "C0SUPPORT" },
        signingSecret: "test-slack-signing-secret",
        userIds: {},
        timeoutMilliseconds: 15_000,
      } as const,
      "slack",
    ],
  ])("builds the adapter named in the configuration", (configuration, name) => {
    expect(createTeamChat(configuration, { fetch, logger }).name).toBe(name);
  });
});

describe("email sender registry", () => {
  it.each([
    [{ adapter: "log" } as const, "log"],
    [
      {
        adapter: "brevo",
        apiKey: "xkeysib-test",
        fromAddress: "replies@halden-roofing.example",
        timeoutMilliseconds: 15_000,
      } as const,
      "brevo",
    ],
  ])("builds the adapter named in the configuration", (configuration, name) => {
    expect(createEmailSender(configuration, { fetch, logger }).name).toBe(name);
  });
});

describe("post scheduler registry", () => {
  it.each([
    [{ adapter: "log" } as const, "log"],
    [
      {
        adapter: "buffer",
        apiKey: "test-buffer-key",
        channelIds: { linkedin: "linkedin-channel-1" },
        timeoutMilliseconds: 15_000,
      } as const,
      "buffer",
    ],
  ])("builds the adapter named in the configuration", (configuration, name) => {
    expect(createPostScheduler(configuration, { fetch, logger }).name).toBe(name);
  });
});
