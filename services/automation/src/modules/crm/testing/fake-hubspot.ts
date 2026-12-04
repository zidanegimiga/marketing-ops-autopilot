// A stand-in for the HubSpot API in tests: answers by method and path, and
// records every call.

export interface RecordedHubspotCall {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly authorization: string | undefined;
}

export type HubspotRoute = (body: unknown) => { status: number; body: unknown };

export function createFakeHubspot(routes: Record<string, HubspotRoute | HubspotRoute[]>) {
  const calls: RecordedHubspotCall[] = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace("https://api.hubapi.com", "");
    const method = init?.method ?? "GET";
    const body = init?.body === undefined ? undefined : JSON.parse(String(init.body));
    const headers = init?.headers as Record<string, string> | undefined;
    calls.push({ method, path, body, authorization: headers?.authorization });

    const route = routes[`${method} ${path}`];
    const handler = Array.isArray(route) ? route.shift() : route;
    if (handler === undefined) {
      return new Response(JSON.stringify({ message: `no fake for ${method} ${path}` }), {
        status: 404,
      });
    }
    const answer = handler(body);
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { fetchFunction, calls };
}

export const noResults: HubspotRoute = () => ({ status: 200, body: { total: 0, results: [] } });

export function found(id: string, properties: Record<string, string | null> = {}): HubspotRoute {
  return () => ({ status: 200, body: { total: 1, results: [{ id, properties }] } });
}

export function created(id: string): HubspotRoute {
  return () => ({ status: 201, body: { id, properties: {} } });
}
