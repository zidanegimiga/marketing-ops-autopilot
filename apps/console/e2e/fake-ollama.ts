import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

// Stands in for Ollama while the journeys run, so every run gets the same
// answers and no model has to be installed. It speaks the part of Ollama's
// /api/chat the service uses, and answers by the shape of the JSON asked for.
//
// The tests steer it through /fake: drafting replies can be made to fail the
// way Ollama does when the model is not pulled, and the calls it took are
// counted, so a test can check that a resend did not repeat earlier steps.

const port = Number(process.env.FAKE_OLLAMA_PORT ?? "11500");

// What the model "reads" from the lead the journeys send
// (fixtures/leads/gutters-runda.json).
const enquiry = {
  name: "Wambui Kariuki",
  email: "wambui.k@example.com",
  phone: null,
  area: "Runda",
  service: "gutters",
  propertyType: "residential",
  urgent: false,
};

const draft = {
  subject: "Your gutters in Runda",
  body: "Hello Wambui, thank you for getting in touch about the overflowing gutters and the loose downpipe at your home in Runda. We would like to visit, check them and give you a quote for cleaning and refixing. Which day this week suits you?",
};

type Kind = "enquiry" | "draft";

const state = {
  draftsFail: false,
  calls: { enquiry: 0, draft: 0 } as Record<Kind, number>,
};

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return chunks.length === 0 ? undefined : JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

// The service sends the Zod schema as Ollama's format. Its fields say which
// step is asking.
function kindOf(body: unknown): Kind | undefined {
  const format = (body as { format?: { properties?: Record<string, unknown> } }).format;
  const fields = Object.keys(format?.properties ?? {});
  if (fields.includes("urgent")) {
    return "enquiry";
  }
  if (fields.includes("body")) {
    return "draft";
  }
  return undefined;
}

async function chat(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = (await readJson(request)) as { model: string };
  const kind = kindOf(body);
  if (kind === undefined) {
    send(response, 400, { error: "the fake model only reads enquiries and drafts replies" });
    return;
  }
  if (kind === "draft" && state.draftsFail) {
    send(response, 404, { error: `model "${body.model}" not found, try pulling it first` });
    return;
  }
  state.calls[kind] += 1;
  const answer = kind === "enquiry" ? enquiry : draft;
  send(response, 200, {
    model: body.model,
    message: { role: "assistant", content: JSON.stringify(answer) },
    prompt_eval_count: 200,
    eval_count: 60,
  });
}

async function control(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.method === "POST") {
    const { draftsFail } = (await readJson(request)) as { draftsFail: boolean };
    state.draftsFail = draftsFail;
    state.calls = { enquiry: 0, draft: 0 };
  }
  send(response, 200, state);
}

const server = createServer((request, response) => {
  const handle =
    request.url === "/api/chat" && request.method === "POST"
      ? chat
      : request.url === "/fake"
        ? control
        : async () => send(response, 200, { status: "fake ollama" });
  handle(request, response).catch((error: unknown) => {
    send(response, 500, { error: String(error) });
  });
});

server.listen(port, "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close());
}
