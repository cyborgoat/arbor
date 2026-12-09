use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params};
use time::{OffsetDateTime, macros::format_description};
use uuid::Uuid;

use super::ProjectStore;
use crate::learning::{
    AnswerState, Assessment, AssessmentContext, AssessmentFeedback, DeleteAssessmentInput,
    LOCAL_ASSESSMENT_MODEL, LearningError, MAX_ANSWER_LENGTH, NodeLearning, RUBRIC_VERSION,
    RecordUnknownAnswerInput, SaveAnswerInput, SetManualMasteryInput, SetStudyGuideRevealedInput,
    UNKNOWN_ANSWER_TEXT, unknown_feedback,
};

impl ProjectStore {
    pub(crate) fn node_learning(&self, node_id: &str) -> Result<NodeLearning, LearningError> {
        let node_id = parse_node_id(node_id)?;
        let read = self.0.unchecked_transaction()?;
        let answer = read_answer(&read, &node_id)?;
        let mut statement = read.prepare(
            "SELECT id, answer_revision, model, rubric_version, feedback_json, accepted_level,
                    answer_text, created_at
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
                    row.get(7)?,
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
                    answer_text,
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
                    answer_text,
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
        let level = feedback.proposed_level;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if read_answer(&transaction, &context.node_id)?.revision != context.revision {
            return Err(LearningError::Stale);
        }
        transaction.execute(
            "INSERT INTO assessments (
                id, node_id, answer_revision, model, rubric_version, feedback_json,
                accepted_level, answer_text, created_at
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                id.to_string(),
                context.node_id,
                context.revision,
                model,
                RUBRIC_VERSION,
                feedback_json,
                level,
                context.answer,
                utc_now()?
            ],
        )?;
        sync_node_mastery(&transaction, &context.node_id, &utc_now()?)?;
        transaction.commit()?;
        Ok(())
    }

    pub(crate) fn set_manual_mastery(
        &mut self,
        input: SetManualMasteryInput,
    ) -> Result<AnswerState, LearningError> {
        let node_id = parse_node_id(&input.node_id)?;
        if input.mastery_level.is_some_and(|level| level > 4) {
            return Err(LearningError::InvalidMasteryLevel);
        }
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let updated = transaction.execute(
            "UPDATE nodes SET manual_mastery_level = ?1 WHERE id = ?2",
            params![input.mastery_level, node_id],
        )?;
        if updated == 0 {
            return Err(LearningError::NodeNotFound);
        }
        sync_node_mastery(&transaction, &node_id, &utc_now()?)?;
        let answer = read_answer(&transaction, &node_id)?;
        transaction.commit()?;
        Ok(answer)
    }

    pub(crate) fn record_unknown_answer(
        &mut self,
        input: RecordUnknownAnswerInput,
    ) -> Result<NodeLearning, LearningError> {
        let node_id = parse_node_id(&input.node_id)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute(
            "UPDATE nodes
             SET answer = ?1, answer_revision = answer_revision + 1, updated_at = ?2
             WHERE id = ?3 AND answer <> ?1",
            params![UNKNOWN_ANSWER_TEXT, utc_now()?, node_id],
        )?;
        let answer = read_answer(&transaction, &node_id)?;
        let already_current = transaction.query_row(
            "SELECT EXISTS(
                 SELECT 1 FROM assessments
                 WHERE node_id = ?1 AND answer_revision = ?2
             )",
            params![node_id, answer.revision],
            |row| row.get::<_, bool>(0),
        )?;
        if !already_current {
            let context = AssessmentContext {
                node_id: node_id.clone(),
                revision: answer.revision,
                question: transaction.query_row(
                    "SELECT question FROM nodes WHERE id = ?1",
                    [&node_id],
                    |row| row.get(0),
                )?,
                answer: answer.text.clone(),
            };
            let feedback = context.validate(unknown_feedback())?;
            let feedback_json =
                serde_json::to_string(&feedback).map_err(|_| LearningError::Storage)?;
            transaction.execute(
                "INSERT INTO assessments (
                    id, node_id, answer_revision, model, rubric_version, feedback_json,
                    accepted_level, answer_text, created_at
                 )
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    Uuid::new_v4().to_string(),
                    context.node_id,
                    context.revision,
                    LOCAL_ASSESSMENT_MODEL,
                    RUBRIC_VERSION,
                    feedback_json,
                    0_u8,
                    context.answer,
                    utc_now()?
                ],
            )?;
            sync_node_mastery(&transaction, &node_id, &utc_now()?)?;
        }
        transaction.commit()?;
        self.node_learning(&input.node_id)
    }

    pub(crate) fn set_study_guide_revealed(
        &mut self,
        input: SetStudyGuideRevealedInput,
    ) -> Result<AnswerState, LearningError> {
        let node_id = parse_node_id(&input.node_id)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let updated = transaction.execute(
            "UPDATE nodes SET study_guide_revealed = ?1, updated_at = ?2 WHERE id = ?3",
            params![input.revealed as i64, utc_now()?, node_id],
        )?;
        if updated == 0 {
            return Err(LearningError::NodeNotFound);
        }
        let answer = read_answer(&transaction, &node_id)?;
        transaction.commit()?;
        Ok(answer)
    }

    pub(crate) fn delete_assessment(
        &mut self,
        input: DeleteAssessmentInput,
    ) -> Result<(), LearningError> {
        let id =
            Uuid::parse_str(&input.assessment_id).map_err(|_| LearningError::AssessmentNotFound)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let node_id: String = transaction
            .query_row(
                "SELECT node_id FROM assessments WHERE id = ?1",
                [id.to_string()],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(LearningError::AssessmentNotFound)?;
        transaction.execute("DELETE FROM assessments WHERE id = ?1", [id.to_string()])?;
        sync_node_mastery(&transaction, &node_id, &utc_now()?)?;
        transaction.commit()?;
        Ok(())
    }
}

fn highest_assessed_mastery(
    connection: &Connection,
    node_id: &str,
) -> Result<Option<(u8, i64)>, LearningError> {
    Ok(connection
        .query_row(
            "SELECT accepted_level, answer_revision FROM assessments
             WHERE node_id = ?1
             ORDER BY accepted_level DESC, created_at DESC, rowid DESC
             LIMIT 1",
            [node_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?)
}

fn sync_node_mastery(
    transaction: &rusqlite::Transaction,
    node_id: &str,
    now: &str,
) -> Result<(), LearningError> {
    let manual: Option<u8> = transaction
        .query_row(
            "SELECT manual_mastery_level FROM nodes WHERE id = ?1",
            [node_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(LearningError::NodeNotFound)?;
    let highest = highest_assessed_mastery(transaction, node_id)?;
    let (assessed_level, assessed_revision) = match highest {
        Some((level, revision)) => (level, Some(revision)),
        None => (0, None),
    };
    let manual = manual.filter(|&level| level != assessed_level);
    let effective_level = manual.unwrap_or(assessed_level);
    transaction.execute(
        "UPDATE nodes
         SET mastery_level = ?1, mastery_revision = ?2, manual_mastery_level = ?3, updated_at = ?4
         WHERE id = ?5",
        params![effective_level, assessed_revision, manual, now, node_id],
    )?;
    Ok(())
}

fn read_answer(connection: &Connection, node_id: &str) -> Result<AnswerState, LearningError> {
    let assessed_mastery_level = highest_assessed_mastery(connection, node_id)?
        .map(|(level, _)| level)
        .unwrap_or(0);
    connection
        .query_row(
            "SELECT answer, answer_revision, mastery_level, manual_mastery_level, mastery_revision,
                    study_guide_revealed
             FROM nodes WHERE id = ?1",
            [node_id],
            |row: &Row<'_>| {
                Ok(AnswerState {
                    text: row.get(0)?,
                    revision: row.get(1)?,
                    mastery_level: row.get(2)?,
                    manual_mastery_level: row.get(3)?,
                    assessed_mastery_level,
                    mastery_revision: row.get(4)?,
                    study_guide_revealed: row.get::<_, i64>(5)? != 0,
                })
            },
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
    fn learning_auto_records_mastery_with_answer_snapshots_and_delete_fallback() {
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
        let first_text = "Gravity produces tides. I can explain them on another planet.";
        let first = save(&mut store, first_text);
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
        let after_first = store.node_learning(&node_id).unwrap();
        assert_eq!(after_first.answer.mastery_level, 4);
        assert_eq!(after_first.answer.mastery_revision, Some(first.revision));
        assert_eq!(after_first.assessments.len(), 1);
        assert_eq!(after_first.assessments[0].accepted_level, 4);
        assert_eq!(after_first.assessments[0].answer_text, first_text);

        let edited = save(&mut store, "The Moon contributes to tides.");
        assert_eq!(edited.mastery_level, 4);
        assert_eq!(edited.mastery_revision, Some(first.revision));
        assert_ne!(edited.mastery_revision, Some(edited.revision));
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
        let after_second = store.node_learning(&node_id).unwrap();
        assert_eq!(after_second.answer.mastery_level, 4);
        assert_eq!(after_second.answer.assessed_mastery_level, 4);
        assert_eq!(after_second.answer.manual_mastery_level, None);
        assert_eq!(after_second.answer.mastery_revision, Some(first.revision));
        assert_eq!(after_second.assessments.len(), 2);
        assert_eq!(after_second.assessments[0].accepted_level, 2);
        assert_eq!(after_second.assessments[0].answer_text, edited.text);
        assert_eq!(after_second.assessments[1].accepted_level, 4);

        let manual = store
            .set_manual_mastery(SetManualMasteryInput {
                node_id: node_id.clone(),
                mastery_level: Some(1),
            })
            .unwrap();
        assert_eq!(manual.mastery_level, 1);
        assert_eq!(manual.manual_mastery_level, Some(1));
        assert_eq!(manual.assessed_mastery_level, 4);

        let cleared_by_matching = store
            .set_manual_mastery(SetManualMasteryInput {
                node_id: node_id.clone(),
                mastery_level: Some(4),
            })
            .unwrap();
        assert_eq!(cleared_by_matching.mastery_level, 4);
        assert_eq!(cleared_by_matching.manual_mastery_level, None);

        store
            .delete_assessment(DeleteAssessmentInput {
                assessment_id: id.to_string(),
            })
            .unwrap();
        let after_delete_highest = store.node_learning(&node_id).unwrap();
        assert_eq!(after_delete_highest.answer.mastery_level, 2);
        assert_eq!(
            after_delete_highest.answer.mastery_revision,
            Some(edited.revision)
        );
        assert_eq!(after_delete_highest.assessments.len(), 1);

        store
            .delete_assessment(DeleteAssessmentInput {
                assessment_id: correction.to_string(),
            })
            .unwrap();
        let after_delete_all = store.node_learning(&node_id).unwrap();
        assert_eq!(after_delete_all.answer.mastery_level, 0);
        assert_eq!(after_delete_all.answer.assessed_mastery_level, 0);
        assert_eq!(after_delete_all.answer.mastery_revision, None);
        assert!(after_delete_all.assessments.is_empty());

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
        assert_eq!(reopened.answer.mastery_level, 0);
        assert_eq!(reopened.answer.revision, edited.revision);
        assert_eq!(reopened.answer.mastery_revision, None);
        assert!(reopened.assessments.is_empty());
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

    #[test]
    fn unknown_answer_records_local_unexplored_without_provider() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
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
        let learning = store
            .record_unknown_answer(RecordUnknownAnswerInput {
                node_id: node_id.clone(),
            })
            .unwrap();
        assert_eq!(learning.answer.text, UNKNOWN_ANSWER_TEXT);
        assert_eq!(learning.answer.mastery_level, 0);
        assert_eq!(learning.assessments.len(), 1);
        assert_eq!(learning.assessments[0].model, LOCAL_ASSESSMENT_MODEL);
        assert_eq!(learning.assessments[0].accepted_level, 0);
        assert!(!learning.answer.study_guide_revealed);

        let again = store
            .record_unknown_answer(RecordUnknownAnswerInput {
                node_id: node_id.clone(),
            })
            .unwrap();
        assert_eq!(again.assessments.len(), 1);
        assert_eq!(again.answer.revision, learning.answer.revision);

        let revealed = store
            .set_study_guide_revealed(SetStudyGuideRevealedInput {
                node_id,
                revealed: true,
            })
            .unwrap();
        assert!(revealed.study_guide_revealed);
    }
}
