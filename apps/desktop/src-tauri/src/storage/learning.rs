use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params};
use time::{OffsetDateTime, macros::format_description};
use uuid::Uuid;

use super::ProjectStore;
use crate::learning::{
    AnswerState, Assessment, AssessmentContext, AssessmentFeedback, LearningError,
    MAX_ANSWER_LENGTH, NodeLearning, RUBRIC_VERSION, ReviewAssessmentInput, SaveAnswerInput,
};

impl ProjectStore {
    pub(crate) fn node_learning(&self, node_id: &str) -> Result<NodeLearning, LearningError> {
        let node_id = parse_node_id(node_id)?;
        let read = self.0.unchecked_transaction()?;
        let answer = read_answer(&read, &node_id)?;
        let mut statement = read.prepare(
            "SELECT id, answer_revision, model, rubric_version, feedback_json, accepted_level, created_at
             FROM assessments WHERE node_id = ?1 ORDER BY created_at DESC, rowid DESC",
        )?;
        let assessments = statement
            .query_map([node_id], |row| {
                let feedback: String = row.get(4)?;
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    feedback,
                    row.get(5)?,
                    row.get(6)?,
                ))
            })?
            .map(|row| {
                let (
                    id,
                    answer_revision,
                    model,
                    rubric_version,
                    feedback,
                    accepted_level,
                    created_at,
                ) = row?;
                Ok(Assessment {
                    id,
                    answer_revision,
                    model,
                    rubric_version,
                    feedback: serde_json::from_str(&feedback)
                        .map_err(|_| LearningError::Storage)?,
                    accepted_level,
                    created_at,
                })
            })
            .collect::<Result<Vec<_>, LearningError>>()?;
        Ok(NodeLearning {
            answer,
            assessments,
        })
    }

    pub(crate) fn save_answer(
        &mut self,
        input: SaveAnswerInput,
    ) -> Result<AnswerState, LearningError> {
        let node_id = parse_node_id(&input.node_id)?;
        if input.text.chars().count() > MAX_ANSWER_LENGTH {
            return Err(LearningError::AnswerTooLong);
        }
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute(
            "UPDATE nodes
             SET answer = ?1, answer_revision = answer_revision + 1, updated_at = ?2
             WHERE id = ?3 AND answer <> ?1",
            params![input.text, utc_now()?, node_id],
        )?;
        let answer = read_answer(&transaction, &node_id)?;
        transaction.commit()?;
        Ok(answer)
    }

    pub(crate) fn assessment_context(
        &self,
        node_id: &str,
        expected_revision: i64,
    ) -> Result<AssessmentContext, LearningError> {
        let node_id = parse_node_id(node_id)?;
        let (revision, question, answer): (i64, String, String) = self
            .0
            .query_row(
                "SELECT answer_revision, question, answer FROM nodes WHERE id = ?1",
                [&node_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?
            .ok_or(LearningError::NodeNotFound)?;
        if revision != expected_revision {
            return Err(LearningError::Stale);
        }
        if answer.trim().is_empty() {
            return Err(LearningError::EmptyAnswer);
        }
        Ok(AssessmentContext {
            node_id,
            revision,
            question,
            answer,
        })
    }

    pub(crate) fn stage_assessment(
        &mut self,
        id: Uuid,
        context: &AssessmentContext,
        model: &str,
        feedback: AssessmentFeedback,
    ) -> Result<(), LearningError> {
        let feedback = context.validate(feedback)?;
        let feedback_json = serde_json::to_string(&feedback).map_err(|_| LearningError::Storage)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if read_answer(&transaction, &context.node_id)?.revision != context.revision {
            return Err(LearningError::Stale);
        }
        transaction.execute(
            "INSERT INTO assessments (id, node_id, answer_revision, model, rubric_version, feedback_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id.to_string(), context.node_id, context.revision, model, RUBRIC_VERSION, feedback_json, utc_now()?],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(crate) fn review_assessment(
        &mut self,
        input: ReviewAssessmentInput,
    ) -> Result<(), LearningError> {
        let id =
            Uuid::parse_str(&input.assessment_id).map_err(|_| LearningError::AssessmentNotFound)?;
        if input.accepted_level > 4 {
            return Err(LearningError::InvalidReview);
        }
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (node_id, revision, accepted_level): (String, i64, Option<u8>) = transaction
            .query_row(
                "SELECT node_id, answer_revision, accepted_level FROM assessments WHERE id = ?1",
                [id.to_string()],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?
            .ok_or(LearningError::AssessmentNotFound)?;
        if let Some(level) = accepted_level {
            return if level == input.accepted_level {
                Ok(())
            } else {
                Err(LearningError::InvalidReview)
            };
        }
        if read_answer(&transaction, &node_id)?.revision != revision {
            return Err(LearningError::Stale);
        }
        transaction.execute(
            "UPDATE assessments SET accepted_level = ?1 WHERE id = ?2",
            params![input.accepted_level, id.to_string()],
        )?;
        transaction.execute(
            "UPDATE nodes SET mastery_level = ?1, mastery_revision = ?2, updated_at = ?3 WHERE id = ?4",
            params![input.accepted_level, revision, utc_now()?, node_id],
        )?;
        transaction.commit()?;
        Ok(())
    }
}

fn read_answer(connection: &Connection, node_id: &str) -> Result<AnswerState, LearningError> {
    connection
        .query_row(
            "SELECT answer, answer_revision, mastery_level, mastery_revision FROM nodes WHERE id = ?1",
            [node_id],
            |row: &Row<'_>| Ok(AnswerState {
                text: row.get(0)?,
                revision: row.get(1)?,
                mastery_level: row.get(2)?,
                mastery_revision: row.get(3)?,
            }),
        )
        .optional()?
        .ok_or(LearningError::NodeNotFound)
}

fn parse_node_id(value: &str) -> Result<String, LearningError> {
    Ok(Uuid::parse_str(value)
        .map_err(|_| LearningError::NodeNotFound)?
        .to_string())
}

fn utc_now() -> Result<String, LearningError> {
    OffsetDateTime::now_utc()
        .format(format_description!(
            "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
        ))
        .map_err(|_| LearningError::Storage)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        ai::ProviderError, graph::UpdateNodeInput, learning::RubricScores,
        projects::CreateProjectInput,
    };

    fn feedback(level: u8, evidence: &str) -> AssessmentFeedback {
        AssessmentFeedback {
            proposed_level: level,
            rubric: RubricScores {
                correctness: 3,
                completeness: 2,
                reasoning: 2,
                application: 1,
                misconceptions: 3,
            },
            evidence: evidence.into(),
            feedback: "Explain how you would apply this result.".into(),
        }
    }

    #[test]
    fn learning_persists_with_explicit_review_and_revision_checks() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut store = ProjectStore::open(&path).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "How do tides work?".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();
        let node_id = project.root.id;
        let initial = store.node_learning(&node_id).unwrap();
        assert_eq!(initial.answer.mastery_level, 0);
        assert_eq!(initial.answer.mastery_revision, None);
        assert!(initial.assessments.is_empty());
        assert!(matches!(
            store.assessment_context(&node_id, 0),
            Err(LearningError::EmptyAnswer)
        ));

        let save = |store: &mut ProjectStore, text: &str| {
            store
                .save_answer(SaveAnswerInput {
                    node_id: node_id.clone(),
                    text: text.into(),
                })
                .unwrap()
        };
        let first = save(
            &mut store,
            "Gravity produces tides. I can explain them on another planet.",
        );
        assert_eq!(save(&mut store, &first.text).revision, first.revision);
        let context = store.assessment_context(&node_id, first.revision).unwrap();
        let id = Uuid::new_v4();
        assert_eq!(
            store.stage_assessment(id, &context, "fixture", feedback(4, "Fabricated evidence")),
            Err(LearningError::Provider(ProviderError::MalformedResponse))
        );
        store
            .stage_assessment(id, &context, "fixture", feedback(4, "another planet"))
            .unwrap();
        assert_eq!(
            store.node_learning(&node_id).unwrap().answer.mastery_level,
            0
        );
        let review = |store: &mut ProjectStore, id: Uuid, accepted_level| {
            store.review_assessment(ReviewAssessmentInput {
                assessment_id: id.to_string(),
                accepted_level,
            })
        };
        review(&mut store, id, 4).unwrap();

        let pending = Uuid::new_v4();
        store
            .stage_assessment(
                pending,
                &context,
                "fixture",
                feedback(2, "Gravity produces tides."),
            )
            .unwrap();
        let edited = save(&mut store, "The Moon contributes to tides.");
        assert_eq!(edited.mastery_level, 4);
        assert_eq!(edited.mastery_revision, Some(first.revision));
        assert_ne!(edited.mastery_revision, Some(edited.revision));
        assert_eq!(review(&mut store, pending, 2), Err(LearningError::Stale));
        assert_eq!(
            store.stage_assessment(
                Uuid::new_v4(),
                &context,
                "fixture",
                feedback(3, "another planet")
            ),
            Err(LearningError::Stale)
        );

        let context = store.assessment_context(&node_id, edited.revision).unwrap();
        let correction = Uuid::new_v4();
        store
            .stage_assessment(correction, &context, "fixture", feedback(2, "The Moon"))
            .unwrap();
        review(&mut store, correction, 1).unwrap();
        // Retrying a past approval must not replace a newer review.
        review(&mut store, id, 4).unwrap();
        store
            .update_node(UpdateNodeInput {
                node_id: node_id.clone(),
                question: None,
                notes: Some("Separate notes".into()),
            })
            .unwrap();
        drop(store);

        let store = ProjectStore::open(&path).unwrap();
        let reopened = store.node_learning(&node_id).unwrap();
        assert_eq!(reopened.answer.text, edited.text);
        assert_eq!(reopened.answer.mastery_level, 1);
        assert_eq!(reopened.answer.revision, edited.revision);
        assert_eq!(reopened.answer.mastery_revision, Some(edited.revision));
        assert_eq!(reopened.assessments.len(), 3);
        assert_eq!(reopened.assessments[0].feedback.proposed_level, 2);
        assert_eq!(reopened.assessments[0].accepted_level, Some(1));
        assert_eq!(reopened.assessments[1].accepted_level, None);
        assert_eq!(reopened.assessments[2].accepted_level, Some(4));
        assert_eq!(reopened.assessments[2].answer_revision, first.revision);
    }

    #[test]
    fn rubric_accepts_every_mastery_level_independently_of_scores() {
        let context = AssessmentContext {
            node_id: Uuid::new_v4().to_string(),
            revision: 1,
            question: "Why?".into(),
            answer: "The evidence.".into(),
        };
        for level in 0..=4 {
            let evidence = if level == 0 { "" } else { "The evidence." };
            assert_eq!(
                context
                    .validate(feedback(level, evidence))
                    .unwrap()
                    .proposed_level,
                level
            );
        }
        assert!(context.validate(feedback(5, "The evidence.")).is_err());
        let mut invalid = feedback(1, "The evidence.");
        invalid.rubric.correctness = 4;
        assert!(context.validate(invalid).is_err());
    }
}
