import { describeContentDraftRepositoryContract } from "../../testing/content-draft-repository-contract.ts";
import { createInMemoryContentDraftRepository } from "./in-memory-content-draft-repository.ts";

describeContentDraftRepositoryContract("in-memory", async () =>
  createInMemoryContentDraftRepository(),
);
