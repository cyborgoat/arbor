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
    use std::{env, fs, path::Path};
    use ts_rs::{Config, TS};

    let config = Config::default();
    let mut generated = String::from(
        "// Generated from Rust IPC types. See AGENTS.md.\n\nimport type { GraphProposal } from \"./proposals.gen\";\n",
    );
    for declaration in [ProjectSetup::decl(&config), SetupQuestion::decl(&config)] {
        generated.push_str(&format!("\nexport {declaration}\n"));
    }
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/setup.gen.ts");
    if env::var_os("ARBOR_UPDATE_CONTRACTS").is_some() {
        fs::write(path, generated).unwrap();
    } else {
        assert_eq!(fs::read_to_string(path).unwrap(), generated);
    }
}
