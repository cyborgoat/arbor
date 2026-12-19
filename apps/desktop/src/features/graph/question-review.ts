import type { Node } from "@/lib/graph.gen";
import type { GraphSuggestion, ProposalDecision } from "@/lib/proposals.gen";
import { normalizeQuestion } from "./normalize-question";

export type QuestionDraft = GraphSuggestion & { accepted: boolean };

export function questionDraft(suggestion: GraphSuggestion): QuestionDraft {
  return { ...suggestion, accepted: !suggestion.candidates.some((candidate) => candidate.exact) };
}

export function reviewQuestions(drafts: QuestionDraft[], nodes: Pick<Node, "id" | "question">[]) {
  const existing = new Map(nodes.map((node) => [normalizeQuestion(node.question), node]));
  const accepted = new Set<string>();
  const decisions: ProposalDecision[] = [];
  const rows = drafts.map((draft) => {
    const key = normalizeQuestion(draft.question);
    const match = existing.get(key);
    // Only an exact match from the staged preview can become a link.
    const reuse = match && draft.candidates.some((candidate) =>
      candidate.exact && candidate.canReuse && candidate.nodeId === match.id
      && normalizeQuestion(candidate.question) === key);
    let issue: string | undefined;
    if (draft.accepted) {
      if (!key) issue = "Enter a question or skip it.";
      else if (accepted.has(key)) issue = "Already selected. Edit this question or skip it.";
      else if (match && !reuse) issue = "Already in this project. Edit this question or skip it.";
      else {
        accepted.add(key);
        decisions.push(match
          ? { type: "reuse", suggestionId: draft.id, nodeId: match.id }
          : { type: "create", suggestionId: draft.id, question: draft.question });
      }
    }
    const similar = draft.candidates.find((candidate) => !candidate.exact);
    const hint = reuse ? `Accept will link the existing question “${match.question}”`
      : match ? "Already in this project."
      : similar ? `Similar to “${similar.question}”` : undefined;
    return { draft, issue, hint };
  });
  return { rows, decisions, invalid: rows.some((row) => row.issue) };
}
