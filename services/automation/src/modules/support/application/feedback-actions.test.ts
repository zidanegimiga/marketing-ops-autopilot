import { describe, expect, it } from "vitest";
import { sampleEmail, sampleReview } from "../testing/sample-feedback.ts";
import { feedbackActions, feedbackReplyForm, replySubject } from "./feedback-actions.ts";

const drafted = { status: "drafted" as const, body: "Thank you.", sources: [] };
const withheld = { status: "withheld" as const, problems: ["too short"] };

const labels = (actions: ReturnType<typeof feedbackActions>) =>
  actions.map((action) => action.label);

describe("feedback actions", () => {
  it("offers Send, Edit and Mark as replied for an email with a drafted reply", () => {
    expect(labels(feedbackActions({ id: "run-13", item: sampleEmail, reply: drafted }))).toEqual([
      "Send",
      "Edit",
      "Mark as replied",
    ]);
  });

  it("offers Write reply when the draft was withheld", () => {
    expect(labels(feedbackActions({ id: "run-13", item: sampleEmail, reply: withheld }))).toEqual([
      "Write reply",
      "Mark as replied",
    ]);
  });

  it("offers only Mark as replied for a review, or an email without an address", () => {
    const { email: _email, ...noAddress } = sampleEmail.customer;

    expect(labels(feedbackActions({ id: "run-12", item: sampleReview, reply: drafted }))).toEqual([
      "Mark as replied",
    ]);
    expect(
      labels(
        feedbackActions({
          id: "run-13",
          item: { ...sampleEmail, customer: noAddress },
          reply: drafted,
        }),
      ),
    ).toEqual(["Mark as replied"]);
  });

  it("answers the email's subject, once", () => {
    expect(replySubject(sampleEmail)).toBe("Re: Invoice question");
    expect(replySubject({ ...sampleEmail, subject: "RE: Invoice question" })).toBe(
      "Re: Invoice question",
    );
    expect(replySubject(sampleReview)).toBe("Your message to Halden Roofing & Exteriors");
  });

  it("fills the reply form with the subject and the draft, or leaves the body empty", () => {
    const form = feedbackReplyForm({ id: "run-13", item: sampleEmail, reply: drafted });
    const empty = feedbackReplyForm({ id: "run-13", item: sampleEmail, reply: withheld });

    expect(form).toEqual({
      formId: "edit-feedback-reply",
      title: "Reply by email",
      submitLabel: "Send",
      privateValue: "run-13",
      inputs: [
        {
          inputId: "subject",
          label: "Subject (to Daniel Kiprop)",
          initialValue: "Re: Invoice question",
          multiline: false,
        },
        { inputId: "body", label: "Message", initialValue: "Thank you.", multiline: true },
      ],
    });
    expect(empty.inputs[1]?.initialValue).toBe("");
  });
});
