import { invoke, isTauri, type InvokeArgs } from "@tauri-apps/api/core";
import type { Attachment, AttachmentError, AttachmentNode, AttachmentRef } from "./attachments.gen";

const messages: Record<AttachmentError, string> = {
  nodeNotFound: "This node is no longer in the project.",
  notFound: "This attachment is no longer on the node.",
  unsupported: "Choose a nonempty UTF-8 text or Markdown file, a PNG, JPEG, WebP, GIF, or a PDF.",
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
  list: (node: AttachmentNode) => call<Attachment[]>("list_node_attachments", { node }),
  add: (node: AttachmentNode) => call<Attachment | null>("attach_node_file", { node }),
  read: (item: AttachmentRef) => call<ArrayBuffer | number[]>("read_node_attachment", { item }),
  save: (item: AttachmentRef) => call<boolean>("save_node_attachment", { item }),
  remove: (item: AttachmentRef) => call<void>("remove_node_attachment", { item }),
};
