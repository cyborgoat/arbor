import { describe, expect, it } from "vitest";
import { questionDraft, reviewQuestions } from "./question-review";

const drafts = ["Mass?", "Force?", "Speed?", "Energy?"].map((question, i) =>
  questionDraft({ id: String(i), question, rationale: "Example", candidates: [] }));
const existing = { id: "force", question: "Force?" };
const candidate = { nodeId: existing.id, question: existing.question, exact: true, canReuse: true };

describe("Accept and Skip", () => {
  it("submits only accepted suggestions with their original IDs and edited text", () => {
    const selected = drafts.map((draft, i) => ({ ...draft, accepted: i % 2 === 0 }));
    selected[2].question = "Velocity?";
    const { decisions, invalid } = reviewQuestions(selected, []);
    expect(invalid).toBe(false);
    expect(decisions).toEqual([
      { type: "create", suggestionId: "0", question: "Mass?" },
      { type: "create", suggestionId: "2", question: "Velocity?" },
    ]);
    selected[1].accepted = true;
    expect(reviewQuestions(selected, []).decisions.map((item) => item.suggestionId)).toEqual(["0", "1", "2"]);
  });

  it("ignores skipped errors, including when every suggestion is skipped", () => {
    const duplicate = { ...drafts[1], question: "MASS!" };
    expect(reviewQuestions([drafts[0], duplicate], []).invalid).toBe(true);
    const skipped = [drafts[0], duplicate, { ...drafts[2], question: "" }].map((draft) => ({ ...draft, accepted: false }));
    expect(reviewQuestions(skipped, [])).toMatchObject({ decisions: [], invalid: false });
    expect(reviewQuestions([...skipped, drafts[3]], []).decisions).toHaveLength(1);
  });

  it("skips exact matches by default and explains permitted reuse before acceptance", () => {
    const match = questionDraft({ ...drafts[1], candidates: [candidate] });
    expect(match.accepted).toBe(false);
    const preview = reviewQuestions([match], [existing]);
    expect(preview.decisions).toHaveLength(0);
    expect(preview.rows[0].hint).toContain(existing.question);
    const accepted = { ...match, accepted: true };
    expect(reviewQuestions([accepted], [existing]).decisions).toEqual([
      { type: "reuse", nodeId: existing.id, suggestionId: match.id },
    ]);
    const edited = { ...accepted, question: "What is net force?" };
    expect(reviewQuestions([edited], [existing]).decisions[0].type).toBe("create");
  });

  it("never links similar, newly conflicting, or ineligible questions", () => {
    for (const candidates of [[], [{ ...candidate, exact: false }], [{ ...candidate, canReuse: false }]]) {
      const row = { ...drafts[1], candidates };
      expect(reviewQuestions([row], [existing])).toMatchObject({ invalid: true, decisions: [] });
    }
  });
});
