use serde::Serialize;

use crate::proposals::GraphProposal;

#[derive(Debug, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(tag = "step", rename_all = "camelCase")]
pub(crate) enum ProjectSetup {
    Questions { proposal: Option<GraphProposal> },
    Answers { questions: Vec<SetupQuestion> },
    Complete,
}

#[derive(Debug, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct SetupQuestion {
    pub node_id: String,
    pub question: String,
    pub answered: bool,
}

#[cfg(test)]
#[test]
fn ipc_contracts_match() {
    use ts_rs::TS;

    let config = ts_rs::Config::default();
    crate::ipc_contracts::check(
        "setup.gen.ts",
        &["import type { GraphProposal } from \"./proposals.gen\";"],
        &[ProjectSetup::decl(&config), SetupQuestion::decl(&config)],
    );
}
