import { describeLeadReplyRepositoryContract } from "../../testing/lead-reply-repository-contract.ts";
import { createInMemoryLeadReplyRepository } from "./in-memory-lead-reply-repository.ts";

describeLeadReplyRepositoryContract("in-memory", async () => createInMemoryLeadReplyRepository());
