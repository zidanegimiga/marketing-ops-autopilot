import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { type ConsoleApi, UnauthorizedError } from "../api/console-api.ts";
import { ConsolePage } from "../runs/ConsolePage.tsx";
import { SignIn } from "../sign-in/SignIn.tsx";
import type { TokenStorage } from "./token-storage.ts";

export interface AppProps {
  readonly createApi: (token: string) => ConsoleApi;
  readonly tokenStorage: TokenStorage;
  // Tests shorten polling; the browser keeps the default.
  readonly pollMilliseconds?: number;
}

export function App({ createApi, tokenStorage, pollMilliseconds = 5000 }: AppProps) {
  const [token, setToken] = useState(tokenStorage.read);
  const [refused, setRefused] = useState(false);

  // A new client per token, so nothing read with one token is shown with another.
  const session = useMemo(() => {
    if (token === null) {
      return null;
    }
    const signOut = (wasRefused: boolean) => {
      tokenStorage.clear();
      setRefused(wasRefused);
      setToken(null);
    };
    const onError = (error: unknown) => {
      if (error instanceof UnauthorizedError) {
        signOut(true);
      }
    };
    const client = new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true } },
    });
    return { api: createApi(token), client, signOut: () => signOut(false) };
  }, [token, createApi, tokenStorage]);

  if (session === null) {
    return (
      <SignIn
        refused={refused}
        onSignIn={(value) => {
          tokenStorage.write(value);
          setRefused(false);
          setToken(value);
        }}
      />
    );
  }
  return (
    <QueryClientProvider client={session.client}>
      <ConsolePage
        api={session.api}
        onSignOut={session.signOut}
        pollMilliseconds={pollMilliseconds}
      />
    </QueryClientProvider>
  );
}
