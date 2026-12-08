use serde::{Deserialize, Serialize};
#[cfg(test)]
use ts_rs::TS;

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct CreateNodeInput {
    pub project_id: String,
    pub question: String,
    pub canvas_x: Option<f64>,
    pub canvas_y: Option<f64>,
}

impl CreateNodeInput {
    pub fn validate(self) -> Result<Self, GraphError> {
        let question = self.question.trim().to_owned();
        if question.is_empty() || question.chars().count() > 500 {
            return Err(GraphError::InvalidQuestion);
        }
        Ok(Self {
            project_id: self.project_id,
            question,
            canvas_x: self.canvas_x,
            canvas_y: self.canvas_y,
        })
    }
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct CreateLinkedNodeInput {
    pub project_id: String,
    pub question: String,
    // Existing node the new node attaches to; projects have no isolated nodes.
    pub linked_node_id: String,
    pub edge_type: EdgeType,
    pub canvas_x: Option<f64>,
    pub canvas_y: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateNodeInput {
    pub node_id: String,
    pub question: Option<String>,
    pub notes: Option<String>,
}

impl UpdateNodeInput {
    pub fn validate(self) -> Result<Self, GraphError> {
        if let Some(ref question) = self.question {
            let trimmed = question.trim();
            if trimmed.is_empty() || trimmed.chars().count() > 500 {
                return Err(GraphError::InvalidQuestion);
            }
        }
        if let Some(ref notes) = self.notes
            && notes.chars().count() > 50000
        {
            return Err(GraphError::InvalidNotes);
        }
        Ok(self)
    }
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateNodePositionInput {
    pub project_id: String,
    pub node_id: String,
    pub canvas_x: f64,
    pub canvas_y: f64,
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct CreateEdgeInput {
    pub project_id: String,
    pub from_node_id: String,
    pub to_node_id: String,
    pub edge_type: EdgeType,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum EdgeType {
    Prerequisite,
    Related,
}

impl EdgeType {
    pub fn as_str(&self) -> &'static str {
        match self {
            EdgeType::Prerequisite => "prerequisite",
            EdgeType::Related => "related",
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub id: String,
    pub question: String,
    pub notes: Option<String>,
    pub mastery_level: u8,
    pub manual_mastery_level: Option<u8>,
    #[cfg_attr(test, ts(type = "number"))]
    pub answer_revision: i64,
    #[cfg_attr(test, ts(type = "number | null"))]
    pub mastery_revision: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct NodePosition {
    pub node_id: String,
    pub canvas_x: f64,
    pub canvas_y: f64,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct LayoutPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct LayoutRoute {
    pub edge_id: String,
    pub points: Vec<LayoutPoint>,
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct SaveGraphLayoutInput {
    pub project_id: String,
    pub center_node_id: String,
    pub expected_center_node_id: String,
    pub expected_edge_ids: Vec<String>,
    pub expected_positions: Vec<NodePosition>,
    pub positions: Vec<NodePosition>,
    pub routes: Vec<LayoutRoute>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct Edge {
    pub id: String,
    pub from_node_id: String,
    pub to_node_id: String,
    pub edge_type: EdgeType,
    pub created_at: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct ProjectGraph {
    pub center_node_id: String,
    pub nodes: Vec<Node>,
    pub positions: Vec<NodePosition>,
    pub edges: Vec<Edge>,
    pub layout_routes: Vec<LayoutRoute>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum GraphError {
    InvalidQuestion,
    InvalidNotes,
    InvalidEdge,
    CycleDetected,
    NodeNotFound,
    EdgeNotFound,
    ProjectNotFound,
    DuplicateEdge,
    InvalidLayout,
    LayoutChanged,
    WouldDisconnect,
    Storage,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ipc_contracts_match() {
        let config = ts_rs::Config::default();
        crate::ipc_contracts::check(
            "graph.gen.ts",
            &[],
            &[
                CreateLinkedNodeInput::decl(&config),
                UpdateNodeInput::decl(&config),
                UpdateNodePositionInput::decl(&config),
                CreateEdgeInput::decl(&config),
                EdgeType::decl(&config),
                Node::decl(&config),
                NodePosition::decl(&config),
                LayoutPoint::decl(&config),
                LayoutRoute::decl(&config),
                SaveGraphLayoutInput::decl(&config),
                Edge::decl(&config),
                ProjectGraph::decl(&config),
                GraphError::decl(&config),
            ],
        );
    }
}
