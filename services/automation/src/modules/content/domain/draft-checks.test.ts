import { describe, expect, it } from "vitest";
import { countWords } from "../../../shared/plain-text.ts";
import { channelBriefs } from "./channel-briefs.ts";
import type { ContentSource } from "./content-source.ts";
import { checkDraft, type DraftRule } from "./draft-checks.ts";

const source: ContentSource = {
  kind: "blog_post",
  title: "Sizing gutters for Nairobi's long rains",
  body: "A 2,400 square metre roof sheds a lot of water. Most homes need 125 mm gutters. ".repeat(
    4,
  ),
  url: "https://halden.example/blog/gutter-sizing",
};

const words = (count: number) => Array.from({ length: count }, () => "water").join(" ");

const linkedin = { source, brief: channelBriefs.linkedin };
const email = { source, brief: channelBriefs.email };

describe("draft checks", () => {
  it("passes a draft that keeps to the brief and the source", () => {
    const body = `${words(70)} Most homes need 125 mm gutters. https://halden.example/blog/gutter-sizing/\n#Nairobi #Gutters`;

    expect(checkDraft({ title: "Gutter sizes", body }, linkedin)).toEqual([]);
  });

  it("asks for the brief's length and a title within its limit", () => {
    expect(checkDraft({ title: "", body: words(20) }, email)).toEqual([
      "the body has 20 words; it needs 60 to 160",
      "the subject is empty",
    ]);
    expect(checkDraft({ title: "x".repeat(71), body: words(90) }, email)).toEqual([
      "the subject has 71 characters; the limit is 70",
    ]);
  });

  it("finds figures the source never gave, however they are written", () => {
    const body = `${words(90)} A 2400 square metre roof. Gutters cost KES 4,500 and last 15.5 years.`;

    expect(checkDraft({ title: "Gutters in 2026", body }, email)).toEqual([
      '"2026" is not in the source; use only figures the source gives',
      '"4,500" is not in the source; use only figures the source gives',
      '"15.5" is not in the source; use only figures the source gives',
    ]);
  });

  it("allows only the source's own address", () => {
    const body = `${words(90)} See www.example.com/offer. Or https://halden.example/blog/gutter-sizing.`;

    expect(checkDraft({ title: "Gutters", body }, email)).toEqual([
      "it links to www.example.com/offer; the only address allowed is https://halden.example/blog/gutter-sizing",
    ]);
    expect(
      checkDraft(
        {
          title: "Gutters",
          body: `${words(90)} Read it at HTTPS://www.Halden.example/blog/gutter-sizing/ or halden.example/blog/gutter-sizing.`,
        },
        email,
      ),
    ).toEqual([]);
    expect(
      checkDraft(
        { title: "Gutters", body: `${words(90)} Book at halden.example/offers today.` },
        email,
      ),
    ).toEqual([
      "it links to halden.example/offers; the only address allowed is https://halden.example/blog/gutter-sizing",
    ]);
    expect(
      checkDraft({ title: "Gutters", body: `${words(90)} It rained.Then it stopped.` }, email),
    ).toEqual([]);
    expect(
      checkDraft(
        {
          title: "Gutters",
          body: `${words(90)} Read more: [https://halden.example/blog/gutter-sizing]`,
        },
        email,
      ),
    ).toEqual([]);
    expect(
      checkDraft(
        { title: "Gutters", body: `${words(90)} Read more: [www.example.com/offer]` },
        email,
      ),
    ).toEqual([
      "it links to www.example.com/offer; the only address allowed is https://halden.example/blog/gutter-sizing",
    ]);
    const { url: _url, ...withoutAddress } = source;
    expect(
      checkDraft(
        { title: "Gutters", body: `${words(90)} https://halden.example/blog/gutter-sizing` },
        { ...email, source: withoutAddress },
      ),
    ).toEqual([
      "it links to https://halden.example/blog/gutter-sizing, but the source has no address; leave links out",
    ]);
  });

  it("refuses placeholders, hype and loud punctuation", () => {
    const body = `Hello [first name], ${words(90)} A game changer ${String.fromCharCode(0x2014)} truly world-class! \u{1F3E0} Reply to {{sender}}.`;

    expect(checkDraft({ title: "Unbeatable gutters", body }, email)).toEqual([
      "it has the placeholder [first name]; write the real words",
      "it has the placeholder {{sender}}; write the real words",
      "it uses an exclamation mark",
      "it uses an emoji",
      "it uses a long dash; use a comma or a full stop instead",
      'it says "game changer", which is hype',
      'it says "unbeatable", which is hype',
      'it says "world-class", which is hype',
    ]);
  });

  it("allows hashtags only where the brief does, up to its limit", () => {
    expect(checkDraft({ title: "Gutters", body: `${words(90)}\n#Nairobi` }, email)).toEqual([
      "it has hashtags; leave them out",
    ]);
    expect(
      checkDraft(
        { title: "Gutters", body: `${words(70)}\n#Nairobi #Gutters #Rain #Roofs` },
        linkedin,
      ),
    ).toEqual(["it has 4 hashtags; the limit is 3"]);
  });

  it("runs the rules it is given", () => {
    const shout: DraftRule = ({ title }) => (title === title.toUpperCase() ? ["it shouts"] : []);

    expect(checkDraft({ title: "GUTTERS", body: "" }, email, [shout])).toEqual(["it shouts"]);
  });

  it("counts words separated by any whitespace", () => {
    expect(countWords("  one two\nthree\t four  ")).toBe(4);
  });
});
