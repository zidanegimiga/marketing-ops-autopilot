import { describeKnowledgeRepositoryContract } from "../../testing/knowledge-repository-contract.ts";
import { createInMemoryKnowledgeRepository } from "./in-memory-knowledge-repository.ts";

describeKnowledgeRepositoryContract("in-memory", async () => createInMemoryKnowledgeRepository());
