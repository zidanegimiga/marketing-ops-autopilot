import { describe, expect, it } from "vitest";
import { sampleSource } from "../testing/sample-content.ts";
import {
  draftMessage,
  draftMessageAfterReview,
  editDraftForm,
  reviewRequestMessage,
} from "./review-messages.ts";

const linkedinDraft = {
  id: "run-7-linkedin-2",
  channel: "linkedin" as const,
  position: 2,
  title: "How we fit them",
  body: "We fit 125 mm gutters.",
};

const emailDraft = {
  ...linkedinDraft,
  id: "run-7-email-1",
  channel: "email" as const,
  position: 1,
};

describe("review messages", () => {
  it("opens the thread with the source and what was withheld", () => {
    const message = reviewRequestMessage(sampleSource, "gutters", 3, [
      { channel: "linkedin", position: 1, problems: ['"4,500" is not in the source'] },
      { channel: "email", position: null, problems: ["the model's answer could not be used"] },
    ]);

    expect(message).toEqual({
      summary: '3 drafts to review from "Sizing gutters for the long rains"',
      headline: '3 drafts to review from "Sizing gutters for the long rains"',
      fields: [
        { label: "Source", value: "Blog post" },
        { label: "Topic", value: "gutters" },
      ],
      sections: [
        { text: "Each draft is in this thread. Approve, edit or reject it there." },
        { title: "LinkedIn post 1 of 2 withheld", text: '- "4,500" is not in the source' },
        { title: "Email withheld", text: "- the model's answer could not be used" },
      ],
      links: [{ label: "Read the post", url: "https://halden.example/blog/gutter-sizing" }],
    });
  });

  it("says when nothing could be drafted", () => {
    const { url: _url, ...withoutAddress } = sampleSource;

    const message = reviewRequestMessage({ ...withoutAddress, kind: "transcript" }, null, 0, [
      { channel: "linkedin", position: null, problems: ["no answer"] },
    ]);

    expect(message).toMatchObject({
      headline: 'No drafts from "Sizing gutters for the long rains"',
      fields: [
        { label: "Source", value: "Transcript" },
        { label: "Topic", value: "Not known" },
      ],
      sections: [{ title: "LinkedIn posts withheld", text: "- no answer" }],
      links: [],
    });
  });

  it("shows a draft with its title and the review buttons", () => {
    expect(draftMessage(linkedinDraft)).toEqual({
      summary: "LinkedIn post 2 of 2: How we fit them",
      headline: "LinkedIn post 2 of 2",
      fields: [{ label: "Label", value: "How we fit them" }],
      sections: [{ text: "We fit 125 mm gutters.", quoted: true }],
      links: [],
      actions: [
        {
          kind: "button",
          actionId: "approve-draft",
          label: "Approve",
          value: "run-7-linkedin-2",
          style: "primary",
        },
        { kind: "button", actionId: "edit-draft", label: "Edit", value: "run-7-linkedin-2" },
        {
          kind: "button",
          actionId: "reject-draft",
          label: "Reject",
          value: "run-7-linkedin-2",
          style: "danger",
        },
      ],
    });
    expect(draftMessage(emailDraft)).toMatchObject({
      headline: "Email",
      fields: [{ label: "Subject", value: "How we fit them" }],
    });
  });

  it("fills the edit form with the draft", () => {
    expect(editDraftForm(emailDraft)).toEqual({
      formId: "edit-draft",
      title: "Edit the email",
      submitLabel: "Approve",
      privateValue: "run-7-email-1",
      inputs: [
        { inputId: "title", label: "Subject", initialValue: "How we fit them", multiline: false },
        { inputId: "body", label: "Text", initialValue: "We fit 125 mm gutters.", multiline: true },
      ],
    });
  });

  it("replaces the buttons with the decision, and shows edited text", () => {
    const posted = draftMessage(linkedinDraft);
    const review = {
      reviewedBy: "wanjiru",
      edited: false,
      title: linkedinDraft.title,
      body: linkedinDraft.body,
    };

    const approved = draftMessageAfterReview(posted, { ...review, decision: "approved" });
    const edited = draftMessageAfterReview(posted, {
      ...review,
      decision: "approved",
      edited: true,
      body: "We fit wider gutters.",
    });
    const rejected = draftMessageAfterReview(posted, { ...review, decision: "rejected" });
    const scheduled = draftMessageAfterReview(posted, {
      ...review,
      decision: "approved",
      goesOutOn: "Tuesday 8 December at 09:00",
    });

    expect(approved.actions).toEqual([]);
    expect(approved.sections.at(-1)).toEqual({ text: "Approved by wanjiru." });
    expect(edited.sections.at(-1)).toEqual({
      title: "Approved by wanjiru, after editing",
      text: "How we fit them\n\nWe fit wider gutters.",
      quoted: true,
    });
    expect(scheduled.sections.slice(-2)).toEqual([
      { text: "Approved by wanjiru." },
      { text: "Goes out on Tuesday 8 December at 09:00." },
    ]);
    expect(rejected.actions).toEqual([]);
    expect(rejected.sections.at(-1)).toEqual({ text: "Rejected by wanjiru." });
    expect(rejected.headline).toBe(posted.headline);
  });
});
