import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { nodeAnswerKey, nodeLearningQuery } from "@/features/learning/queries";
import { AnswerQuestions } from "./answer-questions";

vi.mock("./setup-frame", () => ({ SetupFrame: ({ children }: { children: ReactNode }) => children }));

it("keeps the starter answer editable while the previous keystroke is saving", async () => {
  const client = new QueryClient();
  const nodeId = "first";
  client.setQueryData(nodeLearningQuery(nodeId).queryKey, {
    answer: {
      text: "", revision: 0, masteryLevel: 0, manualMasteryLevel: null,
      assessedMasteryLevel: 0, masteryRevision: null, studyGuideRevealed: false,
    },
    assessments: [],
  });
  const save = client.getMutationCache().build(client, {
    mutationKey: nodeAnswerKey(nodeId),
    mutationFn: async (text: string) => text,
  }).execute("A");
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AnswerQuestions
        project={{
          id: "project", title: "Physics", goal: null, pinned: false, setupPending: true,
          root: { id: "root", question: "Physics" }, createdAt: "", updatedAt: "",
        }}
        questions={[
          { nodeId, question: "What is gravity?", answered: false },
          { nodeId: "second", question: "What is mass?", answered: false },
        ]}
        onInitialize={vi.fn()}
      />
    </QueryClientProvider>,
  );
  await save;
  expect(html).toContain("Saving…");
  expect(html).toMatch(/<textarea[^>]*>A<\/textarea>/);
  expect(html).not.toMatch(/<textarea[^>]* disabled=/);
  expect(html).toMatch(/<\/textarea>.*Back<\/button>.*Next .*Skip — I don’t know.*Initialize project/);
});
