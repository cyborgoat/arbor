import { Channel, invoke, isTauri, type InvokeArgs } from "@tauri-apps/api/core";

import { providerErrorMessages } from "./provider-ipc";
import type {
  AcceptProposalInput,
  AcceptProposalResult,
  ProposalError,
  ProposalEvent,
  StartProposalInput,
} from "./proposals.gen";

const messages: Record<Exclude<ProposalError["code"], "provider">, string> = {
  projectNotFound: "This project could not be found.",
  targetNotFound: "This question is no longer in the project.",
  proposalNotFound: "This preview has expired. Generate a new one.",
  inProgress: "Question generation is already running.",
  stale: "The graph changed. Generate a new preview to continue.",
  invalidDecision: "Check the selected questions and try again.",
  duplicateQuestion: "A question already exists. Edit it, reuse the existing node, or skip it.",
  duplicateLink: "One of these prerequisites is already linked. Choose it only once.",
  cycle: "Reusing this node would create a prerequisite cycle.",
  storage: "Arbor couldn’t save or load this proposal.",
};

const generationMessages = {
  ...providerErrorMessages,
  notConfigured: "Configure a provider in Settings to generate questions.",
  timeout: "Question generation timed out. Try again.",
  cancelled: "Question generation cancelled.",
  responseTooLarge: "The provider returned too much text for question generation.",
};

export class ProposalRequestError extends Error {
  constructor(readonly reason: ProposalError) {
    const message = reason.code === "provider" ? generationMessages[reason.detail] : messages[reason.code];
    super(message ?? "Arbor couldn’t complete this proposal request.");
  }
}

async function call<T>(command: string, args: InvokeArgs): Promise<T> {
  if (!isTauri()) {
    throw new Error("Open the Arbor desktop app to generate questions.");
  }
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    const reason = typeof error === "string" ? parseReason(error) : error;
    if (reason && typeof reason === "object" && "code" in reason) {
      const proposalError = reason as ProposalError;
      if (proposalError.code === "provider" && Object.hasOwn(providerErrorMessages, proposalError.detail)
        || Object.hasOwn(messages, proposalError.code)) {
        throw new ProposalRequestError(proposalError);
      }
    }
    throw new Error("Arbor couldn’t complete this proposal request.", { cause: error });
  }
}

function parseReason(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export const proposals = {
  start: (input: StartProposalInput, onEvent: (event: ProposalEvent) => void) =>
    call<string>("start_graph_proposal", { input, onEvent: new Channel(onEvent) }),
  startSetup: (projectId: string, runId: string) =>
    call<void>("start_setup_questions", { projectId, runId }),
  cancel: (runId: string) => call<void>("cancel_graph_proposal", { runId }),
  discard: (proposalId: string) => call<void>("discard_graph_proposal", { proposalId }),
  acceptOne: (input: AcceptProposalInput) =>
    call<AcceptProposalResult>("accept_graph_proposal", { input, keepRemaining: true }),
  accept: (input: AcceptProposalInput) =>
    call<AcceptProposalResult>("accept_graph_proposal", { input }),
};
