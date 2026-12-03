import { describeRunRepositoryContract } from "../../testing/run-repository-contract.ts";
import { createInMemoryRunRepository } from "./in-memory-run-repository.ts";

describeRunRepositoryContract("in-memory", async () => createInMemoryRunRepository());
