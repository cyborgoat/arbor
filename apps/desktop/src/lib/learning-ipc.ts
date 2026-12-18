import { invoke, isTauri } from "@tauri-apps/api/core";
import type {
  AnswerState, AssessAnswerInput, DeleteAssessmentInput, LearningError, NodeLearning,
  PickedAnswerText, RecordUnknownAnswerInput, SaveAnswerInput, SetManualMasteryInput,
  SetStudyGuideRevealedInput,
} from "./learning.gen";
import { providerErrorMessages } from "./provider-ipc";

interface LearningCommands {
  get_node_learning: { args: { nodeId: string }; result: NodeLearning };
  save_node_answer: { args: { input: SaveAnswerInput }; result: AnswerState };
  record_unknown_answer: { args: { input: RecordUnknownAnswerInput }; result: NodeLearning };
  assess_node_answer: { args: { input: AssessAnswerInput }; result: void };
  cancel_answer_assessment: { args: { runId: string }; result: void };
  delete_answer_assessment: { args: { input: DeleteAssessmentInput }; result: void };
  set_node_mastery_level: { args: { input: SetManualMasteryInput }; result: AnswerState };
  set_study_guide_revealed: { args: { input: SetStudyGuideRevealedInput }; result: AnswerState };
  pick_answer_text_file: { args: Record<string, never>; result: PickedAnswerText | null };
}

const messages: Record<Exclude<LearningError["code"], "provider">, string> = {
  nodeNotFound: "This question could not be found.",
  answerTooLong: "Keep your answer within 12,000 characters.",
  emptyAnswer: "Write an answer before requesting feedback.",
  assessmentNotFound: "This assessment could not be found.",
  invalidReview: "This assessment could not be updated.",
  invalidMasteryLevel: "Choose a mastery level from 0 to 4.",
  inProgress: "An assessment is already running for this question.",
  stale: "The question or answer changed. Request feedback for the current answer.",
  unsupportedFile: "Choose a nonempty UTF-8 text or Markdown file.",
  fileTooLarge: "Choose a text file up to 10 MiB.",
  fileRead: "Arbor couldn’t read the selected file.",
  storage: "Arbor couldn’t save or load the learning record.",
};

const assessmentProviderMessages = {
  cancelled: "Assessment cancelled.",
  notConfigured: "Configure a provider in Settings to request feedback.",
  timeout: "The assessment timed out. Try again.",
  responseTooLarge: "The provider returned more feedback than Arbor can process.",
};

function asLearningError(error: unknown): LearningError | null {
  if (error && typeof error === "object" && "code" in error) {
    return error as LearningError;
  }
  if (typeof error === "string") {
    try {
      const parsed: unknown = JSON.parse(error);
      if (parsed && typeof parsed === "object" && "code" in parsed) {
        return parsed as LearningError;
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function call<C extends keyof LearningCommands>(
  command: C,
  args: LearningCommands[C]["args"],
): Promise<LearningCommands[C]["result"]> {
  if (!isTauri()) throw new Error("Open the Arbor desktop app to use the answer editor.");
  try {
    return await invoke<LearningCommands[C]["result"]>(command, args);
  } catch (error) {
    const reason = asLearningError(error);
    if (reason) {
      if (reason.code === "provider" && Object.hasOwn(providerErrorMessages, reason.detail)) {
        const detail = reason.detail;
        const message = Object.hasOwn(assessmentProviderMessages, detail)
          ? assessmentProviderMessages[detail as keyof typeof assessmentProviderMessages]
          : providerErrorMessages[detail];
        throw new Error(message, { cause: error });
      }
      if (Object.hasOwn(messages, reason.code)) {
        throw new Error(messages[reason.code as keyof typeof messages], { cause: error });
      }
    }
    if (typeof error === "string" && /not allowed|denied|permission/i.test(error)) {
      throw new Error("This learning action isn’t available in the current app build. Restart Arbor and try again.", {
        cause: error,
      });
    }
    // eslint-disable-next-line preserve-caught-error -- IPC diagnostics can include the submitted answer.
    throw new Error("Arbor couldn’t complete this learning request.");
  }
}

export const learning = {
  get: (nodeId: string) => call("get_node_learning", { nodeId }),
  save: (input: SaveAnswerInput) => call("save_node_answer", { input }),
  recordUnknown: (input: RecordUnknownAnswerInput) => call("record_unknown_answer", { input }),
  assess: (input: AssessAnswerInput) => call("assess_node_answer", { input }),
  cancel: (runId: string) => call("cancel_answer_assessment", { runId }),
  delete: (input: DeleteAssessmentInput) => call("delete_answer_assessment", { input }),
  setMastery: (input: SetManualMasteryInput) => call("set_node_mastery_level", { input }),
  setStudyGuideRevealed: (input: SetStudyGuideRevealedInput) =>
    call("set_study_guide_revealed", { input }),
  pickTextFile: () => call("pick_answer_text_file", {}),
};
