use serde::{Deserialize, Serialize};
#[cfg(test)]
use ts_rs::TS;

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectInput {
    pub title: String,
    pub goal: Option<String>,
}

impl CreateProjectInput {
    pub fn validate(self) -> Result<Self, ProjectError> {
        let title = self.title.trim().to_owned();
        if title.is_empty() || title.chars().count() > 160 {
            return Err(ProjectError::InvalidTitle);
        }

        let goal = self
            .goal
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty());
        if goal
            .as_ref()
            .is_some_and(|value| value.chars().count() > 1000)
        {
            return Err(ProjectError::InvalidGoal);
        }

        Ok(Self { title, goal })
    }
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub title: String,
    pub updated_at: String,
    pub setup_pending: bool,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub title: String,
    pub goal: Option<String>,
    pub root: RootNode,
    pub created_at: String,
    pub updated_at: String,
    pub setup_pending: bool,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct RootNode {
    pub id: String,
    pub question: String,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum ProjectError {
    InvalidTitle,
    InvalidGoal,
    SetupIncomplete,
    NotFound,
    Storage,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{env, fs, path::Path};
    use ts_rs::Config;

    #[test]
    fn ipc_contracts_match() {
        let config = Config::default();
        let declarations = [
            CreateProjectInput::decl(&config),
            ProjectSummary::decl(&config),
            RootNode::decl(&config),
            Project::decl(&config),
            ProjectError::decl(&config),
        ];
        let mut generated = String::from("// Generated from Rust IPC types. See AGENTS.md.\n");
        for declaration in declarations {
            generated.push_str(&format!("\nexport {declaration}\n"));
        }

        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/projects.gen.ts");
        if env::var_os("ARBOR_UPDATE_CONTRACTS").is_some() {
            fs::write(path, generated).unwrap();
        } else {
            assert_eq!(
                fs::read_to_string(path).unwrap(),
                generated,
                "Run the contract generation command in AGENTS.md"
            );
        }
    }
}
