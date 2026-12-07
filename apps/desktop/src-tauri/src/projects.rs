use serde::{Deserialize, Serialize};
#[cfg(test)]
use ts_rs::TS;

fn validate_title_and_goal(
    title: String,
    goal: Option<String>,
) -> Result<(String, Option<String>), ProjectError> {
    let title = title.trim().to_owned();
    if title.is_empty() || title.chars().count() > 160 {
        return Err(ProjectError::InvalidTitle);
    }

    let goal = goal
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    if goal
        .as_ref()
        .is_some_and(|value| value.chars().count() > 1000)
    {
        return Err(ProjectError::InvalidGoal);
    }

    Ok((title, goal))
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectInput {
    pub title: String,
    pub goal: Option<String>,
}

impl CreateProjectInput {
    pub fn validate(self) -> Result<Self, ProjectError> {
        let (title, goal) = validate_title_and_goal(self.title, self.goal)?;
        Ok(Self { title, goal })
    }
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateProjectInput {
    pub id: String,
    pub title: String,
    pub goal: Option<String>,
}

impl UpdateProjectInput {
    pub fn validate(self) -> Result<Self, ProjectError> {
        let (title, goal) = validate_title_and_goal(self.title, self.goal)?;
        Ok(Self {
            id: self.id,
            title,
            goal,
        })
    }
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub title: String,
    pub goal: Option<String>,
    pub pinned: bool,
    pub node_count: u32,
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
    pub pinned: bool,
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

    #[test]
    fn ipc_contracts_match() {
        let config = ts_rs::Config::default();
        crate::ipc_contracts::check(
            "projects.gen.ts",
            &[],
            &[
                CreateProjectInput::decl(&config),
                UpdateProjectInput::decl(&config),
                ProjectSummary::decl(&config),
                RootNode::decl(&config),
                Project::decl(&config),
                ProjectError::decl(&config),
            ],
        );
    }
}
