use std::{collections::HashMap, sync::Mutex};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::learning::LearningError;

#[derive(Default)]
pub(crate) struct LearningRuns {
    pub(crate) guides: NodeRuns,
    pub(crate) assessments: NodeRuns,
}

#[derive(Default)]
pub(crate) struct NodeRuns(Mutex<HashMap<Uuid, (Uuid, CancellationToken)>>);

// The reservation lives across provider awaits, but the mutex never does.
pub(crate) struct Reservation<'a> {
    runs: &'a NodeRuns,
    node: Uuid,
    pub(crate) cancel: CancellationToken,
}

impl Drop for Reservation<'_> {
    fn drop(&mut self) {
        self.cancel.cancel();
        if let Ok(mut active) = self.runs.0.lock() {
            active.remove(&self.node);
        }
    }
}

impl NodeRuns {
    pub(crate) fn begin(&self, node: Uuid, id: Uuid) -> Result<Reservation<'_>, LearningError> {
        let mut active = self.0.lock().map_err(|_| LearningError::Storage)?;
        if active.contains_key(&node) {
            return Err(LearningError::InProgress);
        }
        if active.values().any(|(run, _)| *run == id) {
            return Err(LearningError::InvalidReview);
        }
        let cancel = CancellationToken::new();
        active.insert(node, (id, cancel.clone()));
        Ok(Reservation {
            runs: self,
            node,
            cancel,
        })
    }

    pub(crate) fn cancel(&self, id: Uuid) -> Result<(), LearningError> {
        let active = self.0.lock().map_err(|_| LearningError::Storage)?;
        if let Some((_, token)) = active.values().find(|(run, _)| *run == id) {
            token.cancel();
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::ProviderError;

    #[test]
    fn learning_reservations_are_per_node_and_cancel_independently() {
        let runs = NodeRuns::default();
        let node = Uuid::new_v4();
        let id = Uuid::new_v4();
        let first = runs.begin(node, id).unwrap();
        let other = runs.begin(Uuid::new_v4(), Uuid::new_v4()).unwrap();
        assert!(matches!(
            runs.begin(node, Uuid::new_v4()),
            Err(LearningError::InProgress)
        ));
        runs.cancel(id).unwrap();
        assert!(first.cancel.is_cancelled());
        assert!(!other.cancel.is_cancelled());
        drop(first);
        let retry = runs.begin(node, Uuid::new_v4()).unwrap();
        runs.cancel(id).unwrap();
        assert!(!retry.cancel.is_cancelled());
    }

    #[test]
    fn learning_failed_request_releases_reservation() {
        let runs = NodeRuns::default();
        let node = Uuid::new_v4();
        let mock_request = || -> Result<(), LearningError> {
            let _run = runs.begin(node, Uuid::new_v4())?;
            Err(ProviderError::Timeout.into())
        };
        assert_eq!(
            mock_request(),
            Err(LearningError::Provider(ProviderError::Timeout))
        );
        assert!(runs.begin(node, Uuid::new_v4()).is_ok());
    }
}
