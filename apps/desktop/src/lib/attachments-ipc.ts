import { invoke, isTauri, type InvokeArgs } from "@tauri-apps/api/core";
import type {
  Attachment,
  AttachmentError,
  AttachmentNode,
  AttachmentRef,
  ProjectMaterial,
  UpdateAttachmentInput,
} from "./attachments.gen";

const messages: Record<AttachmentError, string> = {
  nodeNotFound: "This node is no longer in the project.",
  notFound: "This attachment is no longer on the node.",
  alreadyAttached: "That question already has this file. The original hasn’t moved.",
  guideExists: "That question already has a study guide. Choose another question.",
  unsupported: "Use nonempty UTF-8 text or Markdown, or choose a PNG, JPEG, WebP, GIF, or PDF.",
  tooLarge: "Choose a file up to 10 MiB.",
  read: "Arbor couldn’t read the selected file.",
  write: "Arbor couldn’t save the copy here. Choose a different location.",
  storage: "Arbor couldn’t load or update attachments. Try again.",
};

async function call<T>(command: string, args: InvokeArgs): Promise<T> {
  if (!isTauri()) throw new Error("Open the Arbor desktop app to manage attachments.");
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    const message = typeof error === "string" && Object.hasOwn(messages, error)
      ? messages[error as AttachmentError]
      : messages.storage;
    throw new Error(message, { cause: error });
  }
}

export const attachments = {
  listProject: (projectId: string) => call<ProjectMaterial[]>("list_project_materials", { projectId }),
  list: (node: AttachmentNode) => call<Attachment[]>("list_node_attachments", { node }),
  add: (node: AttachmentNode) => call<Attachment | null>("attach_node_file", { node }),
  createNote: (node: AttachmentNode) => call<Attachment>("create_node_markdown_note", { node }),
  update: (input: UpdateAttachmentInput) => call<Attachment>("update_node_attachment", { input }),
  read: (item: AttachmentRef) => call<ArrayBuffer | number[]>("read_node_attachment", { item }),
  save: (item: AttachmentRef) => call<boolean>("save_node_attachment", { item }),
  move: (item: AttachmentRef, destinationNodeId: string) =>
    call<Attachment>("move_node_attachment", { item, destinationNodeId }),
  remove: (item: AttachmentRef) => call<void>("remove_node_attachment", { item }),
};
