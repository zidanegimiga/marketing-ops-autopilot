import { describeFeedbackRepositoryContract } from "../../testing/feedback-repository-contract.ts";
import { createInMemoryFeedbackRepository } from "./in-memory-feedback-repository.ts";

describeFeedbackRepositoryContract("in-memory", async () => createInMemoryFeedbackRepository());
