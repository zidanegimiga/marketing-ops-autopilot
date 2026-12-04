import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHttpConsoleApi } from "./api/http-console-api.ts";
import { App } from "./app/App.tsx";
import { createSessionTokenStorage } from "./app/token-storage.ts";
import "./styles.css";

const root = document.getElementById("root");
if (root === null) {
  throw new Error("index.html has no #root element");
}

const createApi = (token: string) => createHttpConsoleApi({ token });

createRoot(root).render(
  <StrictMode>
    <App createApi={createApi} tokenStorage={createSessionTokenStorage()} />
  </StrictMode>,
);
