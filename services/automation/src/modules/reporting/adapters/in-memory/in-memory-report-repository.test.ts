import { describeReportRepositoryContract } from "../../testing/report-repository-contract.ts";
import { createInMemoryReportRepository } from "./in-memory-report-repository.ts";

describeReportRepositoryContract("in-memory", async () => createInMemoryReportRepository());
