export type MaterialDraft = { content: string; filename: string };

// An edit can arrive while a save is in flight. The next write must use the
// returned ID because Arbor can split or deduplicate the stored attachment.
export function materialBuffer(
  initialId: string,
  write: (draft: MaterialDraft & { materialId: string }) => Promise<{ id: string }>,
) {
  let materialId = initialId;
  let pending: MaterialDraft | undefined;
  let writing: Promise<void> | undefined;

  async function drain() {
    while (pending) {
      const draft = pending;
      const saved = await write({ ...draft, materialId });
      materialId = saved.id;
      if (pending === draft) pending = undefined;
    }
  }

  return {
    stage(draft: MaterialDraft) {
      pending = draft;
    },
    get id() { return materialId; },
    async flush() {
      if (!pending) return true;
      writing ??= drain().finally(() => { writing = undefined; });
      try {
        await writing;
        return true;
      } catch {
        // Keep the draft in the editor for correction or retry.
        return false;
      }
    },
  };
}
