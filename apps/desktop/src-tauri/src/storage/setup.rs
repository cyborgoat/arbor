use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use uuid::Uuid;

use super::{ProjectStore, storage_error};
use crate::{
    projects::{Project, ProjectError},
    proposals::{GraphProposal, ProposalContext, ProposalError},
    setup::{ProjectSetup, SetupQuestion},
};

impl ProjectStore {
    pub(crate) fn get_project_setup(&self, project_id: &str) -> Result<ProjectSetup, ProjectError> {
        let project_id = Uuid::parse_str(project_id)
            .map_err(|_| ProjectError::NotFound)?
            .to_string();
        let read = self.0.unchecked_transaction().map_err(storage_error)?;
        if !setup_pending(&read, &project_id)? {
            return Ok(ProjectSetup::Complete);
        }

        let questions = setup_questions(&read, &project_id)?;
        if !questions.is_empty() {
            return Ok(ProjectSetup::Answers { questions });
        }

        let preview: Option<(String, String)> = read
            .query_row(
                "SELECT g.id, g.suggestions_json FROM graph_proposals g
                 JOIN projects p ON p.id = g.project_id
                 WHERE p.id = ?1 AND g.for_setup = 1 AND g.accepted_count IS NULL
                   AND g.target_node_id = p.root_node_id AND g.base_revision = p.graph_revision",
                [&project_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(storage_error)?;
        let proposal = preview
            .map(|(id, json)| {
                let suggestions = serde_json::from_str(&json).map_err(|_| ProjectError::Storage)?;
                Ok(GraphProposal { id, suggestions })
            })
            .transpose()?;
        Ok(ProjectSetup::Questions { proposal })
    }

    pub(crate) fn finish_project_setup(
        &mut self,
        project_id: &str,
        manual: bool,
    ) -> Result<Project, ProjectError> {
        let project_id = Uuid::parse_str(project_id)
            .map_err(|_| ProjectError::NotFound)?
            .to_string();
        let write = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        if setup_pending(&write, &project_id)? {
            let questions = setup_questions(&write, &project_id)?;
            let can_finish = if manual {
                questions.is_empty()
            } else {
                !questions.is_empty() && questions.iter().all(|question| question.answered)
            };
            if !can_finish {
                return Err(ProjectError::SetupIncomplete);
            }

            write
                .execute(
                    "DELETE FROM project_setup_questions WHERE project_id = ?1",
                    [&project_id],
                )
                .map_err(storage_error)?;
            write.execute(
                "DELETE FROM graph_proposals WHERE project_id = ?1 AND for_setup = 1 AND accepted_count IS NULL",
                [&project_id],
            ).map_err(storage_error)?;
            write.execute(
                "UPDATE projects SET setup_pending = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1",
                [&project_id],
            ).map_err(storage_error)?;
        }
        write.commit().map_err(storage_error)?;
        self.get(&project_id)
    }
}

pub(super) fn check_setup_phase(
    connection: &Connection,
    context: &ProposalContext,
    for_setup: bool,
) -> Result<(), ProposalError> {
    let project_id = context.project_id.to_string();
    let (pending, has_questions): (bool, bool) = connection.query_row(
        "SELECT setup_pending, EXISTS (SELECT 1 FROM project_setup_questions WHERE project_id = ?1)
         FROM projects WHERE id = ?1",
        [&project_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    if pending != for_setup || (for_setup && (!context.is_root || has_questions)) {
        return Err(ProposalError::Stale);
    }
    Ok(())
}

fn setup_pending(connection: &Connection, project_id: &str) -> Result<bool, ProjectError> {
    connection
        .query_row(
            "SELECT setup_pending FROM projects WHERE id = ?1",
            [project_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(storage_error)?
        .ok_or(ProjectError::NotFound)
}

fn setup_questions(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<SetupQuestion>, ProjectError> {
    let mut statement = connection
        .prepare(
            "SELECT n.id, n.question, n.answer FROM project_setup_questions s
         JOIN nodes n ON n.id = s.node_id WHERE s.project_id = ?1 ORDER BY s.position",
        )
        .map_err(storage_error)?;
    let rows = statement
        .query_map([project_id], |row| {
            let answer: String = row.get(2)?;
            Ok(SetupQuestion {
                node_id: row.get(0)?,
                question: row.get(1)?,
                answered: !answer.trim().is_empty(),
            })
        })
        .map_err(storage_error)?;
    rows.collect::<Result<_, _>>().map_err(storage_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        learning::SaveAnswerInput,
        projects::CreateProjectInput,
        proposals::{
            AcceptProposalInput, ModelProposal, ModelSuggestion, ProposalDecision,
            StartProposalInput,
        },
    };

    fn create(store: &mut ProjectStore, guided: bool) -> Project {
        store
            .create(
                CreateProjectInput {
                    title: "How do tides work?".into(),
                    goal: None,
                },
                guided,
            )
            .unwrap()
    }

    fn model_output() -> ModelProposal {
        ModelProposal {
            suggestions: [
                "What causes gravitational attraction?",
                "How does the Moon orbit Earth?",
                "What are spring tides?",
                "Why are there two high tides?",
            ]
            .into_iter()
            .map(|question| ModelSuggestion {
                question: question.into(),
                rationale: "A useful prerequisite.".into(),
            })
            .collect(),
        }
    }

    #[test]
    fn guided_setup_resumes_review_and_answers_and_requires_saved_answers() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut store = ProjectStore::open(&path).unwrap();
        let project = create(&mut store, true);
        let id = &project.id;
        assert!(store.list().unwrap()[0].setup_pending);
        assert!(matches!(
            store.get_project_setup(id).unwrap(),
            ProjectSetup::Questions { proposal: None }
        ));
        assert!(matches!(
            store.proposal_context(StartProposalInput {
                project_id: id.clone(),
                target_node_id: project.root.id.clone(),
            }),
            Err(ProposalError::Stale)
        ));
        let context = store.setup_proposal_context(id).unwrap();
        let proposal_id = Uuid::new_v4();
        store
            .stage_graph_proposal(proposal_id, &context, "fixture", model_output())
            .unwrap();
        assert_eq!(store.get_graph(id).unwrap().nodes.len(), 1);
        drop(store);

        let mut store = ProjectStore::open(&path).unwrap();
        let ProjectSetup::Questions {
            proposal: Some(preview),
        } = store.get_project_setup(id).unwrap()
        else {
            panic!("expected the staged preview after reopening");
        };
        assert_eq!(preview.id, proposal_id.to_string());

        let selection = [
            (2, "What makes spring tides stronger?"),
            (0, "What causes gravitational attraction?"),
        ];
        let input = || AcceptProposalInput {
            proposal_id: preview.id.clone(),
            decisions: selection
                .iter()
                .map(|(index, question)| ProposalDecision::Create {
                    suggestion_id: preview.suggestions[*index].id.clone(),
                    question: (*question).into(),
                })
                .collect(),
        };
        assert_eq!(
            store.accept_graph_proposal(input()).unwrap().accepted_count,
            2
        );
        assert_eq!(
            store.accept_graph_proposal(input()).unwrap().accepted_count,
            2
        );
        assert_eq!(store.get_graph(id).unwrap().edges.len(), 2);
        let ProjectSetup::Answers { questions } = store.get_project_setup(id).unwrap() else {
            panic!("expected the ordered approved questions");
        };
        assert_eq!(
            questions
                .iter()
                .map(|q| q.question.as_str())
                .collect::<Vec<_>>(),
            selection.map(|(_, question)| question)
        );
        assert!(questions.iter().all(|question| !question.answered));
        assert_eq!(
            store.finish_project_setup(id, false),
            Err(ProjectError::SetupIncomplete)
        );
        assert_eq!(
            store.finish_project_setup(id, true),
            Err(ProjectError::SetupIncomplete)
        );

        let save = |store: &mut ProjectStore, index: usize, text: &str| {
            store
                .save_answer(SaveAnswerInput {
                    node_id: questions[index].node_id.clone(),
                    text: text.into(),
                })
                .unwrap();
        };
        save(
            &mut store,
            0,
            "The solar and lunar tidal effects mostly align.",
        );
        save(&mut store, 1, " \n\u{2003}\t");
        drop(store);

        let mut store = ProjectStore::open(&path).unwrap();
        let ProjectSetup::Answers { questions: resumed } = store.get_project_setup(id).unwrap()
        else {
            panic!("expected setup to resume at the answer step");
        };
        assert!(resumed[0].answered);
        assert!(!resumed[1].answered);
        assert_eq!(
            store.finish_project_setup(id, false),
            Err(ProjectError::SetupIncomplete)
        );
        save(&mut store, 1, "Objects with mass attract one another.");
        assert!(!store.finish_project_setup(id, false).unwrap().setup_pending);
        assert!(matches!(
            store.get_project_setup(id).unwrap(),
            ProjectSetup::Complete
        ));
        assert_eq!(store.get_graph(id).unwrap().nodes.len(), 3);
        assert_eq!(
            store
                .node_learning(&questions[1].node_id)
                .unwrap()
                .answer
                .text,
            "Objects with mass attract one another."
        );
    }

    #[test]
    fn continuing_manually_discards_previews_and_rejects_a_late_generation_result() {
        let mut store = ProjectStore::open(std::path::Path::new(":memory:")).unwrap();
        let manual = create(&mut store, false);
        assert!(matches!(
            store.get_project_setup(&manual.id).unwrap(),
            ProjectSetup::Complete
        ));
        let guided = create(&mut store, true);
        let id = &guided.id;
        let context = store.setup_proposal_context(id).unwrap();
        let preview = store
            .stage_graph_proposal(Uuid::new_v4(), &context, "fixture", model_output())
            .unwrap();
        assert!(!store.finish_project_setup(id, true).unwrap().setup_pending);
        assert_eq!(
            store.accept_graph_proposal(AcceptProposalInput {
                proposal_id: preview.id,
                decisions: vec![ProposalDecision::Create {
                    suggestion_id: preview.suggestions[0].id.clone(),
                    question: preview.suggestions[0].question.clone(),
                }],
            }),
            Err(ProposalError::ProposalNotFound)
        );
        assert!(matches!(
            store.stage_graph_proposal(Uuid::new_v4(), &context, "fixture", model_output()),
            Err(ProposalError::Stale)
        ));
        assert_eq!(store.get_graph(id).unwrap().nodes.len(), 1);
    }
}
