use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::{
    graph::EdgeType,
    proposals::{
        AcceptProposalInput, AcceptProposalResult, DuplicateCandidate, GraphProposal,
        GraphSuggestion, MAX_SUGGESTIONS, ModelProposal, ProposalContext, ProposalDecision,
        ProposalError, StartProposalInput, normalize_question, valid_question,
    },
};

use super::setup::check_setup_phase;
use super::{
    ProjectStore, insert_project_edge, insert_project_node, prerequisite_position,
    would_create_cycle,
};

impl ProjectStore {
    pub(crate) fn proposal_context(
        &self,
        input: StartProposalInput,
    ) -> Result<ProposalContext, ProposalError> {
        let project_id =
            Uuid::parse_str(&input.project_id).map_err(|_| ProposalError::ProjectNotFound)?;
        let target_node_id =
            Uuid::parse_str(&input.target_node_id).map_err(|_| ProposalError::TargetNotFound)?;
        let context = read_context(&self.0, project_id, target_node_id)?;
        check_setup_phase(&self.0, &context, false)?;
        Ok(context)
    }

    pub(crate) fn setup_proposal_context(
        &self,
        project_id: &str,
    ) -> Result<ProposalContext, ProposalError> {
        let project_id = Uuid::parse_str(project_id).map_err(|_| ProposalError::ProjectNotFound)?;
        let root: String = self
            .0
            .query_row(
                "SELECT root_node_id FROM projects WHERE id = ?1",
                [project_id.to_string()],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(ProposalError::ProjectNotFound)?;
        let root = Uuid::parse_str(&root).map_err(|_| ProposalError::Storage)?;
        let mut context = read_context(&self.0, project_id, root)?;
        check_setup_phase(&self.0, &context, true)?;
        context.for_setup = true;
        Ok(context)
    }

    pub(crate) fn stage_graph_proposal(
        &mut self,
        id: Uuid,
        context: &ProposalContext,
        model: &str,
        output: ModelProposal,
    ) -> Result<GraphProposal, ProposalError> {
        let output = context.validate(output)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        // A sibling may have finished while the provider was working. Rebuild
        // candidates against the current graph only if the prompt is unchanged.
        let current = current_context(
            &transaction,
            context.project_id,
            context.target_node_id,
            context.for_setup,
        )?;
        if current.question != context.question
            || current.goal != context.goal
            || current.is_root != context.is_root
            || (context.for_setup && current.revision != context.revision)
        {
            return Err(ProposalError::Stale);
        }

        let project = context.project_id.to_string();
        let target = context.target_node_id.to_string();
        let questions = project_questions(&transaction, &project)?;
        let suggestions = output
            .suggestions
            .into_iter()
            .map(|suggestion| {
                let candidates = duplicate_candidates(
                    &transaction,
                    &project,
                    &target,
                    &suggestion.question,
                    &questions,
                )?;
                Ok(GraphSuggestion {
                    id: Uuid::new_v4().to_string(),
                    question: suggestion.question,
                    rationale: suggestion.rationale,
                    candidates,
                })
            })
            .collect::<Result<Vec<_>, ProposalError>>()?;

        let json = serde_json::to_string(&suggestions).map_err(|_| ProposalError::Storage)?;
        // Bound abandoned previews to one pending proposal per node.
        transaction.execute(
            "DELETE FROM graph_proposals
             WHERE project_id = ?1 AND target_node_id = ?2 AND accepted_count IS NULL",
            params![project, target],
        )?;
        let id = id.to_string();
        transaction.execute(
            "INSERT INTO graph_proposals (id, project_id, target_node_id, base_revision, model, suggestions_json, created_at, for_setup)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, project, target, current.revision, model, json, utc_now()?, context.for_setup],
        )?;
        transaction.commit()?;
        Ok(GraphProposal { id, suggestions })
    }

    pub(crate) fn discard_graph_proposal(&mut self, id: Uuid) -> Result<(), ProposalError> {
        self.0.execute(
            "DELETE FROM graph_proposals WHERE id = ?1 AND accepted_count IS NULL",
            [id.to_string()],
        )?;
        Ok(())
    }

    pub(crate) fn accept_graph_proposal(
        &mut self,
        input: AcceptProposalInput,
    ) -> Result<AcceptProposalResult, ProposalError> {
        self.apply_proposal(input, false)
    }

    pub(crate) fn accept_one_suggestion(
        &mut self,
        input: AcceptProposalInput,
    ) -> Result<AcceptProposalResult, ProposalError> {
        if input.decisions.len() != 1 {
            return Err(ProposalError::InvalidDecision);
        }
        self.apply_proposal(input, true)
    }

    fn apply_proposal(
        &mut self,
        input: AcceptProposalInput,
        keep_remaining: bool,
    ) -> Result<AcceptProposalResult, ProposalError> {
        let id =
            Uuid::parse_str(&input.proposal_id).map_err(|_| ProposalError::ProposalNotFound)?;
        if !(1..=MAX_SUGGESTIONS).contains(&input.decisions.len()) {
            return Err(ProposalError::InvalidDecision);
        }
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let staged = read_proposal(&transaction, id)?;
        let suggestions: Vec<GraphSuggestion> =
            serde_json::from_str(&staged.suggestions).map_err(|_| ProposalError::Storage)?;
        // The consumed suggestion's Rust-generated UUID identifies the remaining
        // preview. Retrying the same decision returns the same continuation.
        let remaining_proposal_id = if keep_remaining {
            if staged.for_setup {
                return Err(ProposalError::InvalidDecision);
            }
            let selected = input.decisions[0].suggestion_id();
            let suggestion = suggestions
                .iter()
                .find(|s| s.id == selected)
                .ok_or(ProposalError::InvalidDecision)?;
            if suggestions.len() < 2 {
                return Err(ProposalError::InvalidDecision);
            }
            Some(suggestion.id.clone())
        } else {
            None
        };
        if let Some(count) = staged.accepted_count {
            if let Some(next_id) = &remaining_proposal_id {
                let pending: bool = transaction.query_row(
                    "SELECT EXISTS(SELECT 1 FROM graph_proposals
                     WHERE id = ?1 AND project_id = ?2 AND target_node_id = ?3 AND accepted_count IS NULL)",
                    params![next_id, staged.project_id, staged.target_id],
                    |row| row.get(0),
                )?;
                if !pending {
                    return Err(ProposalError::Stale);
                }
            }
            return Ok(AcceptProposalResult {
                accepted_count: count,
                created_node_ids: Vec::new(),
                remaining_proposal_id,
            });
        }
        let project_id = Uuid::parse_str(&staged.project_id).map_err(|_| ProposalError::Storage)?;
        let target_id = Uuid::parse_str(&staged.target_id).map_err(|_| ProposalError::Storage)?;
        let current = current_context(&transaction, project_id, target_id, staged.for_setup)?;
        if current.revision != staged.revision {
            return Err(ProposalError::Stale);
        }
        let mut known_questions = project_questions(&transaction, &staged.project_id)?
            .into_iter()
            .map(|(_, question)| normalize_question(&question))
            .collect::<HashSet<_>>();
        let mut used = HashSet::new();
        let mut created_node_ids = Vec::new();
        let now = utc_now()?;

        for (position, decision) in input.decisions.iter().enumerate() {
            let suggestion_id = decision.suggestion_id();
            let suggestion = suggestions
                .iter()
                .find(|suggestion| suggestion.id == suggestion_id)
                .filter(|_| used.insert(suggestion_id))
                .ok_or(ProposalError::InvalidDecision)?;

            let prerequisite = match decision {
                ProposalDecision::Create { question, .. } => {
                    let question = question.trim();
                    if !valid_question(question) {
                        return Err(ProposalError::InvalidDecision);
                    }
                    if !known_questions.insert(normalize_question(question)) {
                        return Err(ProposalError::DuplicateQuestion);
                    }
                    let position =
                        prerequisite_position(&transaction, &staged.project_id, &staged.target_id)?;
                    let id = insert_project_node(
                        &transaction,
                        project_id,
                        question.to_owned(),
                        position,
                        &now,
                    )?
                    .id;
                    created_node_ids.push(id.clone());
                    id
                }
                ProposalDecision::Reuse { node_id, .. } => {
                    if !suggestion
                        .candidates
                        .iter()
                        .any(|candidate| candidate.node_id == *node_id && candidate.can_reuse)
                    {
                        return Err(ProposalError::InvalidDecision);
                    }
                    node_id.clone()
                }
            };
            insert_project_edge(
                &transaction,
                &staged.project_id,
                &prerequisite,
                &staged.target_id,
                EdgeType::Prerequisite,
                &now,
            )?;
            if staged.for_setup {
                transaction.execute(
                    "INSERT INTO project_setup_questions (project_id, node_id, position) VALUES (?1, ?2, ?3)",
                    params![staged.project_id, prerequisite, position as i64],
                )?;
            }
        }

        let count = input.decisions.len() as u32;
        transaction.execute(
            "UPDATE graph_proposals SET accepted_count = ?1 WHERE id = ?2",
            params![count, id.to_string()],
        )?;
        if !staged.for_setup {
            // Approval only adds nodes and links. Keep peer previews from this
            // exact revision usable. Each approval still checks live duplicates,
            // membership and cycles. Never revive an already stale preview.
            transaction.execute(
                "UPDATE graph_proposals
                 SET base_revision = (SELECT graph_revision FROM projects WHERE id = ?1)
                 WHERE project_id = ?1 AND base_revision = ?2 AND target_node_id != ?3
                   AND accepted_count IS NULL AND for_setup = 0",
                params![staged.project_id, staged.revision, staged.target_id],
            )?;
        }
        if let Some(next_id) = &remaining_proposal_id {
            let remaining: Vec<_> = suggestions
                .iter()
                .filter(|item| item.id != *next_id)
                .collect();
            let json = serde_json::to_string(&remaining).map_err(|_| ProposalError::Storage)?;
            transaction.execute(
                "INSERT INTO graph_proposals (id, project_id, target_node_id, base_revision, model, suggestions_json, created_at, for_setup)
                 SELECT ?1, g.project_id, g.target_node_id, p.graph_revision, g.model, ?2, ?3, 0
                 FROM graph_proposals g JOIN projects p ON p.id = g.project_id WHERE g.id = ?4",
                params![next_id, json, now, id.to_string()],
            )?;
        }
        transaction.commit()?;
        Ok(AcceptProposalResult {
            accepted_count: count,
            created_node_ids,
            remaining_proposal_id,
        })
    }
}

fn read_context(
    connection: &Connection,
    project: Uuid,
    target: Uuid,
) -> Result<ProposalContext, ProposalError> {
    let (revision, root, goal) = connection
        .query_row(
            "SELECT graph_revision, root_node_id, goal FROM projects WHERE id = ?1",
            [project.to_string()],
            |row| Ok((row.get(0)?, row.get::<_, String>(1)?, row.get(2)?)),
        )
        .optional()?
        .ok_or(ProposalError::ProjectNotFound)?;

    let question = connection
        .query_row(
            "SELECT n.question FROM nodes n JOIN project_nodes pn ON pn.node_id = n.id
         WHERE pn.project_id = ?1 AND n.id = ?2",
            params![project.to_string(), target.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(ProposalError::TargetNotFound)?;

    Ok(ProposalContext {
        project_id: project,
        target_node_id: target,
        revision,
        is_root: root == target.to_string(),
        for_setup: false,
        question,
        goal,
    })
}

fn current_context(
    connection: &Connection,
    project: Uuid,
    target: Uuid,
    for_setup: bool,
) -> Result<ProposalContext, ProposalError> {
    let context = read_context(connection, project, target).map_err(|error| match error {
        ProposalError::ProjectNotFound | ProposalError::TargetNotFound => ProposalError::Stale,
        other => other,
    })?;
    check_setup_phase(connection, &context, for_setup)?;
    Ok(context)
}

struct StagedProposal {
    project_id: String,
    target_id: String,
    revision: i64,
    suggestions: String,
    accepted_count: Option<u32>,
    for_setup: bool,
}

fn read_proposal(connection: &Connection, id: Uuid) -> Result<StagedProposal, ProposalError> {
    connection
        .query_row(
            "SELECT project_id, target_node_id, base_revision, suggestions_json, accepted_count, for_setup
         FROM graph_proposals WHERE id = ?1",
            [id.to_string()],
            |row| {
                Ok(StagedProposal {
                    project_id: row.get(0)?,
                    target_id: row.get(1)?,
                    revision: row.get(2)?,
                    suggestions: row.get(3)?,
                    accepted_count: row.get(4)?,
                    for_setup: row.get(5)?,
                })
            },
        )
        .optional()?
        .ok_or(ProposalError::ProposalNotFound)
}

fn project_questions(
    connection: &Connection,
    project: &str,
) -> Result<Vec<(String, String)>, ProposalError> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.question FROM nodes n JOIN project_nodes pn ON pn.node_id = n.id
         WHERE pn.project_id = ?1 ORDER BY n.created_at, n.id",
    )?;
    let questions = statement.query_map([project], |row| Ok((row.get(0)?, row.get(1)?)))?;
    Ok(questions.collect::<Result<_, _>>()?)
}

fn duplicate_candidates(
    transaction: &Transaction,
    project: &str,
    target: &str,
    question: &str,
    known: &[(String, String)],
) -> Result<Vec<DuplicateCandidate>, ProposalError> {
    const MAX_CANDIDATES: usize = 3;
    let normalized = normalize_question(question);
    let exact = known
        .iter()
        .filter(|(id, existing)| id != target && normalize_question(existing) == normalized);
    let mut matches = exact
        .take(MAX_CANDIDATES)
        .map(|(id, question)| (id.clone(), question.clone(), true))
        .collect::<Vec<_>>();

    if matches.is_empty()
        && let Some(query) = search_query(question)
    {
        let mut statement = transaction.prepare(
            "SELECT n.id, n.question FROM node_questions
             JOIN nodes n ON n.rowid = node_questions.rowid
             JOIN project_nodes pn ON pn.node_id = n.id
             WHERE node_questions MATCH ?1 AND pn.project_id = ?2 AND n.id != ?3
             ORDER BY rank, n.id LIMIT ?4",
        )?;
        let rows = statement.query_map(
            params![query, project, target, MAX_CANDIDATES as u32],
            |row| Ok((row.get(0)?, row.get(1)?, false)),
        )?;
        matches = rows.collect::<Result<_, _>>()?;
    }

    matches
        .into_iter()
        .map(|(node_id, question, exact)| {
            let linked: bool = transaction.query_row(
                "SELECT EXISTS(SELECT 1 FROM project_edges pe JOIN edges e ON e.id = pe.edge_id
             WHERE pe.project_id = ?1 AND e.from_node_id = ?2 AND e.to_node_id = ?3
               AND e.edge_type = 'prerequisite')",
                params![project, node_id, target],
                |row| row.get(0),
            )?;
            let can_reuse = !linked && !would_create_cycle(transaction, &node_id, target)?;
            Ok(DuplicateCandidate {
                node_id,
                question,
                exact,
                can_reuse,
            })
        })
        .collect()
}

fn search_query(question: &str) -> Option<String> {
    let words = question
        .split(|character: char| !character.is_alphanumeric())
        .map(str::to_lowercase)
        .filter(|word| {
            word.chars().count() >= 3
                && !matches!(
                    word.as_str(),
                    "what"
                        | "which"
                        | "when"
                        | "where"
                        | "why"
                        | "how"
                        | "the"
                        | "are"
                        | "does"
                        | "can"
                        | "could"
                        | "and"
                        | "for"
                        | "with"
                        | "from"
                        | "about"
                )
        })
        .take(12)
        .map(|word| format!("\"{word}\""))
        .collect::<Vec<_>>();
    (!words.is_empty()).then(|| words.join(" OR "))
}

fn utc_now() -> Result<String, ProposalError> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|_| ProposalError::Storage)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        ai::ProviderError,
        graph::{CreateEdgeInput, CreateNodeInput, UpdateNodeInput, UpdateNodePositionInput},
        projects::{CreateProjectInput, Project},
        proposals::ModelSuggestion,
    };

    fn project(store: &mut ProjectStore) -> Project {
        store
            .create(
                CreateProjectInput {
                    title: "How does a Transformer work?".into(),
                    goal: Some("Explain the attention mechanism".into()),
                },
                false,
            )
            .unwrap()
    }

    fn context(store: &ProjectStore, project: &Project, target: &str) -> ProposalContext {
        store
            .proposal_context(StartProposalInput {
                project_id: project.id.clone(),
                target_node_id: target.into(),
            })
            .unwrap()
    }

    fn output(questions: &[&str]) -> ModelProposal {
        ModelProposal {
            suggestions: questions
                .iter()
                .map(|question| ModelSuggestion {
                    question: (*question).into(),
                    rationale: "Builds conceptual foundations.".into(),
                })
                .collect(),
        }
    }

    fn new_question(proposal: &GraphProposal, index: usize, question: &str) -> ProposalDecision {
        ProposalDecision::Create {
            suggestion_id: proposal.suggestions[index].id.clone(),
            question: question.into(),
        }
    }

    fn manual_node(store: &mut ProjectStore, project: &Project, question: &str) -> String {
        store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: question.into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap()
            .id
    }

    #[test]
    fn proposed_prerequisites_are_staged_then_applied_atomically_and_survive_restart() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut store = ProjectStore::open(&path).unwrap();
        let project = project(&mut store);
        let existing = manual_node(&mut store, &project, "What is attention?");
        let context = context(&store, &project, &project.root.id);
        let preview = store
            .stage_graph_proposal(
                Uuid::new_v4(),
                &context,
                "fixture",
                output(&[
                    "WHAT is  attention!",
                    "How does attention assign weights?",
                    "What is layer normalization?",
                    "How do token embeddings work?",
                ]),
            )
            .unwrap();
        let exact = &preview.suggestions[0].candidates[0];
        assert!(exact.exact && exact.can_reuse);
        assert_eq!(exact.node_id, existing);
        let similar = &preview.suggestions[1].candidates[0];
        assert!(!similar.exact && similar.can_reuse);
        assert_eq!(similar.node_id, existing);
        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 2);
        assert!(graph.edges.is_empty());

        assert_eq!(
            store.accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id.clone(),
                decisions: vec![
                    new_question(&preview, 1, "How is attention scored?"),
                    new_question(&preview, 2, "what is attention"),
                ],
            }),
            Err(ProposalError::DuplicateQuestion)
        );
        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 2);
        assert!(graph.edges.is_empty());

        store
            .update_node_position(UpdateNodePositionInput {
                project_id: project.id.clone(),
                node_id: existing.clone(),
                canvas_x: 40.0,
                canvas_y: 50.0,
            })
            .unwrap();
        store
            .update_node(UpdateNodeInput {
                node_id: existing.clone(),
                question: None,
                notes: Some("Keep this note".into()),
            })
            .unwrap();

        let accept = || AcceptProposalInput {
            proposal_id: preview.id.clone(),
            decisions: vec![
                ProposalDecision::Reuse {
                    suggestion_id: preview.suggestions[0].id.clone(),
                    node_id: existing.clone(),
                },
                new_question(&preview, 1, "How is attention scored?"),
            ],
        };
        let first = store.accept_graph_proposal(accept()).unwrap();
        assert_eq!(first.accepted_count, 2);
        assert_eq!(first.created_node_ids.len(), 1);
        drop(store);
        let mut store = ProjectStore::open(&path).unwrap();
        let second = store.accept_graph_proposal(accept()).unwrap();
        assert_eq!(second.accepted_count, 2);
        assert!(second.created_node_ids.is_empty());
        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 3);
        assert_eq!(graph.edges.len(), 2);
        let position = |id: &str| {
            graph
                .positions
                .iter()
                .find(|pos| pos.node_id == id)
                .unwrap()
        };
        let added = position(&first.created_node_ids[0]);
        let root = position(&project.root.id);
        assert!(added.canvas_x > root.canvas_x + 208.0);
        assert_eq!(added.canvas_y, root.canvas_y);
        assert_eq!(position(&existing).canvas_x, 40.0);
        assert_eq!(position(&existing).canvas_y, 50.0);
        assert!(
            graph
                .edges
                .iter()
                .all(|edge| edge.to_node_id == project.root.id
                    && edge.edge_type == EdgeType::Prerequisite)
        );
        assert!(
            graph
                .nodes
                .iter()
                .any(|node| node.question == "How is attention scored?")
        );
        assert!(
            graph
                .nodes
                .iter()
                .any(|node| node.id == existing && node.notes.as_deref() == Some("Keep this note"))
        );
    }

    #[test]
    fn rejects_invalid_stale_and_discarded_proposals_without_graph_writes() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
        let project = project(&mut store);
        let snapshot = context(&store, &project, &project.root.id);
        let questions = ["A?", "B?", "C?", "D?"];
        assert!(matches!(
            store.stage_graph_proposal(
                Uuid::new_v4(),
                &snapshot,
                "fixture",
                output(&["A?", "a!", "C?", "D?"])
            ),
            Err(ProposalError::Provider(ProviderError::MalformedResponse))
        ));
        let preview = store
            .stage_graph_proposal(Uuid::new_v4(), &snapshot, "fixture", output(&questions))
            .unwrap();
        store
            .update_node(UpdateNodeInput {
                node_id: project.root.id.clone(),
                question: Some("How does a decoder work?".into()),
                notes: None,
            })
            .unwrap();
        assert_eq!(
            store.accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id.clone(),
                decisions: vec![new_question(&preview, 0, "A?")],
            }),
            Err(ProposalError::Stale)
        );
        assert!(matches!(
            store.stage_graph_proposal(Uuid::new_v4(), &snapshot, "fixture", output(&questions)),
            Err(ProposalError::Stale)
        ));
        store
            .discard_graph_proposal(Uuid::parse_str(&preview.id).unwrap())
            .unwrap();
        assert_eq!(
            store.accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id.clone(),
                decisions: vec![new_question(&preview, 0, "A?")],
            }),
            Err(ProposalError::ProposalNotFound)
        );
        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 1);
        assert!(graph.edges.is_empty());
    }

    #[test]
    fn expansion_targets_the_selected_node_and_blocks_cyclic_reuse() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
        let project = project(&mut store);
        let target = manual_node(&mut store, &project, "How is attention scored?");
        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: target.clone(),
                to_node_id: project.root.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();
        let snapshot = context(&store, &project, &target);
        assert!(!snapshot.is_root);
        let preview = store
            .stage_graph_proposal(
                Uuid::new_v4(),
                &snapshot,
                "fixture",
                output(&[
                    "How does a transformer work?",
                    "How is a dot product calculated?",
                ]),
            )
            .unwrap();
        let cyclic = &preview.suggestions[0].candidates[0];
        assert!(cyclic.exact && !cyclic.can_reuse);
        assert_eq!(
            store.accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id.clone(),
                decisions: vec![ProposalDecision::Reuse {
                    suggestion_id: preview.suggestions[0].id.clone(),
                    node_id: project.root.id.clone()
                }],
            }),
            Err(ProposalError::InvalidDecision)
        );
        let accepted = store
            .accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id.clone(),
                decisions: vec![new_question(
                    &preview,
                    1,
                    "How is a dot product calculated?",
                )],
            })
            .unwrap();
        assert_eq!(accepted.accepted_count, 1);
        assert_eq!(accepted.created_node_ids.len(), 1);
        let graph = store.get_graph(&project.id).unwrap();
        let prerequisite = graph
            .nodes
            .iter()
            .find(|node| node.question.contains("dot product"))
            .unwrap();
        assert!(
            graph
                .edges
                .iter()
                .any(|edge| edge.to_node_id == target && edge.from_node_id == prerequisite.id)
        );
    }

    #[test]
    fn single_approval_keeps_only_other_suggestions_and_retries_safely() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
        let project = project(&mut store);
        let snapshot = context(&store, &project, &project.root.id);
        let questions = [
            "What is a vector?",
            "What is a matrix?",
            "What is a tensor?",
            "What is a scalar?",
        ];
        let proposal = store
            .stage_graph_proposal(Uuid::new_v4(), &snapshot, "fixture", output(&questions))
            .unwrap();
        let choose = |id: &str, index: usize| AcceptProposalInput {
            proposal_id: id.to_owned(),
            decisions: vec![new_question(&proposal, index, questions[index])],
        };
        let first = store
            .accept_one_suggestion(choose(&proposal.id, 1))
            .unwrap();
        assert_eq!(first.created_node_ids.len(), 1);
        let retry = store
            .accept_one_suggestion(choose(&proposal.id, 1))
            .unwrap();
        assert_eq!(retry.remaining_proposal_id, first.remaining_proposal_id);
        assert!(retry.created_node_ids.is_empty());
        assert_eq!(
            store.accept_one_suggestion(choose(&proposal.id, 0)),
            Err(ProposalError::Stale)
        );
        let next = first.remaining_proposal_id.unwrap();
        assert_eq!(
            store.accept_one_suggestion(choose(&next, 1)),
            Err(ProposalError::InvalidDecision)
        );
        assert_eq!(store.get_graph(&project.id).unwrap().nodes.len(), 2);
        let second = store.accept_one_suggestion(choose(&next, 3)).unwrap();
        let last = store
            .accept_graph_proposal(choose(&second.remaining_proposal_id.unwrap(), 0))
            .unwrap();
        assert!(last.remaining_proposal_id.is_none());
        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 4);
        assert_eq!(graph.edges.len(), 3);
        assert!(!graph.nodes.iter().any(|node| node.question == questions[2]));
    }

    #[test]
    fn concurrent_previews_survive_sibling_approval_and_recheck_duplicates() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
        let project = project(&mut store);
        let a = manual_node(&mut store, &project, "What is attention?");
        let b = manual_node(&mut store, &project, "What is a transformer layer?");
        let root = context(&store, &project, &project.root.id);
        let first = context(&store, &project, &a);
        let second = context(&store, &project, &b);
        let stage = |store: &mut ProjectStore, snapshot: &ProposalContext| {
            store
                .stage_graph_proposal(
                    Uuid::new_v4(),
                    snapshot,
                    "fixture",
                    output(&[
                        "What is a vector?",
                        "What is a matrix?",
                        "What is a tensor?",
                        "What is a scalar?",
                    ]),
                )
                .unwrap()
        };
        let approve = |store: &mut ProjectStore, preview: &GraphProposal, index: usize| {
            store.accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id.clone(),
                decisions: vec![new_question(
                    preview,
                    index,
                    &preview.suggestions[index].question,
                )],
            })
        };
        let first = stage(&mut store, &first);
        let second = stage(&mut store, &second);
        approve(&mut store, &second, 0).unwrap();
        // The root response arrives after the second request was accepted.
        let root = stage(&mut store, &root);
        assert!(root.suggestions[0].candidates[0].exact);
        assert_eq!(
            approve(&mut store, &first, 0),
            Err(ProposalError::DuplicateQuestion)
        );
        approve(&mut store, &first, 1).unwrap();
        approve(&mut store, &root, 2).unwrap();
        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 6);
        assert_eq!(graph.edges.len(), 3);
    }

    #[test]
    fn concurrent_reuse_cannot_close_a_cycle() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
        let project = project(&mut store);
        let a = manual_node(&mut store, &project, "First?");
        let b = manual_node(&mut store, &project, "Second?");
        let mut reuse = |target: &str, question: &str, candidate: &str| {
            let snapshot = context(&store, &project, target);
            let preview = store
                .stage_graph_proposal(
                    Uuid::new_v4(),
                    &snapshot,
                    "fixture",
                    output(&[question, "Another question?"]),
                )
                .unwrap();
            AcceptProposalInput {
                proposal_id: preview.id,
                decisions: vec![ProposalDecision::Reuse {
                    suggestion_id: preview.suggestions[0].id.clone(),
                    node_id: candidate.into(),
                }],
            }
        };
        let first = reuse(&a, "Second?", &b);
        let second = reuse(&b, "First?", &a);
        store.accept_graph_proposal(first).unwrap();
        assert_eq!(
            store.accept_graph_proposal(second),
            Err(ProposalError::Cycle)
        );
        assert_eq!(store.get_graph(&project.id).unwrap().edges.len(), 1);
    }

    #[test]
    fn migration_indexes_questions_from_existing_projects() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut connection = Connection::open(&path).unwrap();
        for migration in &super::super::MIGRATIONS[..3] {
            connection.execute_batch(migration).unwrap();
        }
        connection.pragma_update(None, "user_version", 3).unwrap();
        let project_id = Uuid::new_v4().to_string();
        let root = Uuid::new_v4().to_string();
        let existing = Uuid::new_v4().to_string();
        let now = utc_now().unwrap();
        let seed = connection.transaction().unwrap();
        seed.execute(
            "INSERT INTO nodes (id, question, created_at, updated_at)
             VALUES (?1, 'What should I learn?', ?3, ?3), (?2, 'How do embeddings encode meaning?', ?3, ?3)",
            params![root, existing, now],
        ).unwrap();
        seed.execute(
            "INSERT INTO projects (id, title, root_node_id, created_at, updated_at)
             VALUES (?1, 'What should I learn?', ?2, ?3, ?3)",
            params![project_id, root, now],
        )
        .unwrap();
        seed.execute(
            "INSERT INTO project_nodes (project_id, node_id) VALUES (?1, ?2), (?1, ?3)",
            params![project_id, root, existing],
        )
        .unwrap();
        seed.commit().unwrap();
        drop(connection);

        let mut store = ProjectStore::open(&path).unwrap();
        let project = store.get(&project_id).unwrap();
        assert!(!project.setup_pending);
        let snapshot = context(&store, &project, &project.root.id);
        let preview = store
            .stage_graph_proposal(
                Uuid::new_v4(),
                &snapshot,
                "fixture",
                output(&[
                    "Why are embeddings useful?",
                    "What is attention?",
                    "How is context represented?",
                    "How do tokens work?",
                ]),
            )
            .unwrap();
        assert_eq!(preview.suggestions[0].candidates[0].node_id, existing);
        assert!(!preview.suggestions[0].candidates[0].exact);
    }
}
