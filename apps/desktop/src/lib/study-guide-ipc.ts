import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { providerErrorMessages } from "./provider-ipc";
import type {
  GenerateStudyGuideInput,
  StudyGuideAttachment,
  StudyGuideError,
  StudyGuideEvent,
} from "./study-guides.gen";

interface StudyGuideCommands {
  generate_node_study_guide: {
    args: { input: GenerateStudyGuideInput; onEvent: Channel<StudyGuideEvent> };
    result: StudyGuideAttachment;
  };
  cancel_study_guide_generation: { args: { runId: string }; result: void };
}

const messages: Record<Exclude<StudyGuideError["code"], "provider">, string> = {
  nodeNotFound: "This question could not be found.",
  inProgress: "A study guide is already in progress for this question.",
  invalidReview: "This study guide request could not be started.",
  unsupported: "The study guide content was not valid Markdown.",
  tooLarge: "The study guide is too large to save.",
  storage: "Arbor couldn’t save or load the study guide.",
};

const studyGuideProviderMessages = {
  cancelled: "Study guide cancelled.",
  notConfigured: "Configure a provider in Settings to generate a study guide.",
  timeout: "Study guide generation timed out. Try again.",
  responseTooLarge: "The provider returned more text than Arbor can process.",
};

async function call<C extends keyof StudyGuideCommands>(
  command: C,
  args: StudyGuideCommands[C]["args"],
): Promise<StudyGuideCommands[C]["result"]> {
  if (!isTauri()) throw new Error("Open the Arbor desktop app to generate study guides.");
  try {
    return await invoke<StudyGuideCommands[C]["result"]>(command, args);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error) {
      const reason = error as StudyGuideError;
      if (reason.code === "provider" && Object.hasOwn(providerErrorMessages, reason.detail)) {
        const detail = reason.detail;
        const message = Object.hasOwn(studyGuideProviderMessages, detail)
          ? studyGuideProviderMessages[detail as keyof typeof studyGuideProviderMessages]
          : providerErrorMessages[detail];
        throw new Error(message, { cause: error });
      }
      if (Object.hasOwn(messages, reason.code)) {
        throw new Error(messages[reason.code as keyof typeof messages], { cause: error });
      }
    }
    // eslint-disable-next-line preserve-caught-error -- IPC diagnostics may include model output.
    throw new Error("Arbor couldn’t generate this study guide.");
  }
}

export const studyGuides = {
  generate: (
    input: GenerateStudyGuideInput,
    onEvent?: (event: StudyGuideEvent) => void,
  ) =>
    call("generate_node_study_guide", {
      input,
      onEvent: new Channel(onEvent ?? (() => {})),
    }),
  cancel: (runId: string) => call("cancel_study_guide_generation", { runId }),
};
