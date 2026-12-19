use std::{collections::HashSet, path::Path, time::Duration};

use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use time::{OffsetDateTime, macros::format_description};
use uuid::Uuid;

use crate::graph::{
    CreateEdgeInput, CreateLinkedNodeInput, CreateNodeInput, Edge, EdgeType, GraphError, Node,
    NodePosition, ProjectGraph, UpdateNodeInput, UpdateNodePositionInput,
};
use crate::projects::{
    CreateProjectInput, Project, ProjectError, ProjectSummary, RootNode, UpdateProjectInput,
};

mod attachments;
pub(crate) mod bundle;
pub(crate) mod folder;
mod layout;
mod learning;
mod proposals;
mod provider;
mod search;
mod setup;

use layout::{load_center, load_layout_routes, read_node_positions, write_node_position};

const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_project_library.sql"),
    include_str!("../migrations/0002_graph_workspace.sql"),
    include_str!("../migrations/0003_provider_settings.sql"),
    include_str!("../migrations/0004_graph_proposals.sql"),
    include_str!("../migrations/0005_node_learning.sql"),
    include_str!("../migrations/0006_guided_project_setup.sql"),
    include_str!("../migrations/0007_graph_layout.sql"),
    include_str!("../migrations/0008_graph_centers.sql"),
    include_str!("../migrations/0009_node_attachments.sql"),
    include_str!("../migrations/0010_multiple_provider_profiles.sql"),
    include_str!("../migrations/0011_project_pinning.sql"),
    include_str!("../migrations/0012_assessment_answer_snapshots.sql"),
    include_str!("../migrations/0013_manual_mastery.sql"),
    include_str!("../migrations/0014_study_guide_reveal.sql"),
    include_str!("../migrations/0015_web_search_settings.sql"),
    include_str!("../migrations/0016_project_folder.sql"),
    include_str!("../migrations/0017_node_folder_migration.sql"),
    include_str!("../migrations/0018_search_providers.sql"),
];

#[derive(Debug, thiserror::Error)]
pub enum OpenError {
    #[error("SQLite initialization failed: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("database schema version {0} is unsupported by this Arbor build")]
    UnsupportedSchema(i32),
}

pub struct ProjectStore(Connection);

impl ProjectStore {
    pub fn open(path: &Path) -> Result<Self, OpenError> {
        let mut connection = Connection::open(path)?;
        connection.busy_timeout(Duration::from_secs(3))?;
        connection.pragma_update(None, "foreign_keys", true)?;

        let migration = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let current: i32 = migration.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if !(0..=MIGRATIONS.len() as i32).contains(&current) {
            return Err(OpenError::UnsupportedSchema(current));
        }
        for (index, script) in MIGRATIONS.iter().enumerate().skip(current as usize) {
            migration.execute_batch(script)?;
            migration.pragma_update(None, "user_version", index as i32 + 1)?;
        }
        migration.commit()?;

        Ok(Self(connection))
    }

    pub fn create(
        &mut self,
        input: CreateProjectInput,
        guided: bool,
    ) -> Result<Project, ProjectError> {
        let CreateProjectInput { title, goal } = input.validate()?;
        let id = Uuid::new_v4().to_string();
        let root = RootNode {
            id: Uuid::new_v4().to_string(),
            question: title.clone(),
        };
        let now = OffsetDateTime::now_utc()
            .format(format_description!(
                "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
            ))
            .map_err(|_| ProjectError::Storage)?;

        let transaction = self.0.transaction().map_err(storage_error)?;
        transaction
            .execute(
                "INSERT INTO nodes (id, question, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
                params![root.id, root.question, now],
            )
            .map_err(storage_error)?;
        transaction
            .execute(
                "INSERT INTO projects (id, title, goal, root_node_id, created_at, updated_at, setup_pending)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)",
                params![id, title, goal, root.id, now, guided],
            )
            .map_err(storage_error)?;
        transaction
            .execute(
                "INSERT INTO project_nodes (project_id, node_id) VALUES (?1, ?2)",
                params![id, root.id],
            )
            .map_err(storage_error)?;
        transaction.commit().map_err(storage_error)?;

        Ok(Project {
            id,
            title,
            goal,
            pinned: false,
            root,
            created_at: now.clone(),
            updated_at: now,
            setup_pending: guided,
        })
    }

    pub fn list(&self) -> Result<Vec<ProjectSummary>, ProjectError> {
        let mut statement = self
            .0
            .prepare(
                "SELECT p.id, p.title, p.goal, p.pinned,
                        (SELECT COUNT(*) FROM project_nodes pn WHERE pn.project_id = p.id),
                        p.updated_at, p.setup_pending
                 FROM projects p
                 ORDER BY p.pinned DESC, p.updated_at DESC, p.id",
            )
            .map_err(storage_error)?;
        let rows = statement
            .query_map([], |row| {
                Ok(ProjectSummary {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    goal: row.get(2)?,
                    pinned: row.get(3)?,
                    node_count: row.get(4)?,
                    updated_at: row.get(5)?,
                    setup_pending: row.get(6)?,
                })
            })
            .map_err(storage_error)?;
        rows.collect::<Result<_, _>>().map_err(storage_error)
    }

    pub fn get(&self, id: &str) -> Result<Project, ProjectError> {
        let id = Uuid::parse_str(id).map_err(|_| ProjectError::NotFound)?;
        self.0
            .query_row(
                "SELECT p.id, p.title, p.goal, p.pinned, n.id, n.question, p.created_at, p.updated_at, p.setup_pending
                 FROM projects p JOIN nodes n ON n.id = p.root_node_id WHERE p.id = ?1",
                [id.to_string()],
                |row| {
                    Ok(Project {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        goal: row.get(2)?,
                        pinned: row.get(3)?,
                        root: RootNode {
                            id: row.get(4)?,
                            question: row.get(5)?,
                        },
                        created_at: row.get(6)?,
                        updated_at: row.get(7)?,
                        setup_pending: row.get(8)?,
                    })
                },
            )
            .optional()
            .map_err(storage_error)?
            .ok_or(ProjectError::NotFound)
    }

    pub fn update_project(&mut self, input: UpdateProjectInput) -> Result<Project, ProjectError> {
        let UpdateProjectInput { id, title, goal } = input.validate()?;
        let id = Uuid::parse_str(&id)
            .map_err(|_| ProjectError::NotFound)?
            .to_string();
        let now = OffsetDateTime::now_utc()
            .format(format_description!(
                "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
            ))
            .map_err(|_| ProjectError::Storage)?;

        let updated = self
            .0
            .execute(
                "UPDATE projects SET title = ?2, goal = ?3, updated_at = ?4 WHERE id = ?1",
                params![id, title, goal, now],
            )
            .map_err(storage_error)?;
        if updated == 0 {
            return Err(ProjectError::NotFound);
        }
        self.get(&id)
    }

    pub fn set_project_pinned(
        &mut self,
        id: &str,
        pinned: bool,
    ) -> Result<ProjectSummary, ProjectError> {
        let id = Uuid::parse_str(id)
            .map_err(|_| ProjectError::NotFound)?
            .to_string();
        let updated = self
            .0
            .execute(
                "UPDATE projects SET pinned = ?2 WHERE id = ?1",
                params![id, pinned],
            )
            .map_err(storage_error)?;
        if updated == 0 {
            return Err(ProjectError::NotFound);
        }
        self.0
            .query_row(
                "SELECT p.id, p.title, p.goal, p.pinned,
                        (SELECT COUNT(*) FROM project_nodes pn WHERE pn.project_id = p.id),
                        p.updated_at, p.setup_pending
                 FROM projects p
                 WHERE p.id = ?1",
                [&id],
                |row| {
                    Ok(ProjectSummary {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        goal: row.get(2)?,
                        pinned: row.get(3)?,
                        node_count: row.get(4)?,
                        updated_at: row.get(5)?,
                        setup_pending: row.get(6)?,
                    })
                },
            )
            .optional()
            .map_err(storage_error)?
            .ok_or(ProjectError::NotFound)
    }

    pub fn delete_project(&mut self, id: &str) -> Result<(), ProjectError> {
        let id = Uuid::parse_str(id)
            .map_err(|_| ProjectError::NotFound)?
            .to_string();
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;

        if !delete_project_rows(&transaction, &id).map_err(storage_error)? {
            return Err(ProjectError::NotFound);
        }
        transaction.commit().map_err(storage_error)
    }

    pub fn get_graph(&self, project_id: &str) -> Result<ProjectGraph, GraphError> {
        let project_id = Uuid::parse_str(project_id)
            .map_err(|_| GraphError::ProjectNotFound)?
            .to_string();
        let center_node_id = load_center(&self.0, &project_id)?;

        let mut stmt = self
            .0
            .prepare(
                "SELECT n.id, n.question, n.notes, n.created_at, n.updated_at,
                        n.mastery_level, n.answer_revision, n.mastery_revision,
                        n.manual_mastery_level
                 FROM nodes n
                 JOIN project_nodes pn ON pn.node_id = n.id
                 WHERE pn.project_id = ?1
                 ORDER BY n.created_at",
            )
            .map_err(graph_storage_error)?;
        let nodes = stmt
            .query_map([&project_id], read_graph_node)
            .map_err(graph_storage_error)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(graph_storage_error)?;

        let positions = read_node_positions(&self.0, &project_id)?;

        let mut stmt = self
            .0
            .prepare(
                "SELECT e.id, e.from_node_id, e.to_node_id, e.edge_type, e.created_at
                 FROM edges e
                 JOIN project_edges pe ON pe.edge_id = e.id
                 WHERE pe.project_id = ?1
                 ORDER BY e.created_at",
            )
            .map_err(graph_storage_error)?;
        let edges = stmt
            .query_map([&project_id], |row| {
                let edge_type_str: String = row.get(3)?;
                let edge_type = match edge_type_str.as_str() {
                    "prerequisite" => EdgeType::Prerequisite,
                    "related" => EdgeType::Related,
                    _ => return Err(rusqlite::Error::InvalidQuery),
                };
                Ok(Edge {
                    id: row.get(0)?,
                    from_node_id: row.get(1)?,
                    to_node_id: row.get(2)?,
                    edge_type,
                    created_at: row.get(4)?,
                })
            })
            .map_err(graph_storage_error)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(graph_storage_error)?;

        Ok(ProjectGraph {
            center_node_id,
            nodes,
            positions,
            edges,
            layout_routes: load_layout_routes(&self.0, &project_id)?,
        })
    }

    #[cfg(test)]
    pub fn create_node(&mut self, input: CreateNodeInput) -> Result<Node, GraphError> {
        let CreateNodeInput {
            project_id,
            question,
            canvas_x,
            canvas_y,
        } = input.validate()?;

        let project_id = Uuid::parse_str(&project_id).map_err(|_| GraphError::ProjectNotFound)?;
        let now = OffsetDateTime::now_utc()
            .format(format_description!(
                "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
            ))
            .map_err(|_| GraphError::Storage)?;

        let transaction = self.0.transaction().map_err(graph_storage_error)?;

        let project_exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                [project_id.to_string()],
                |row| row.get(0),
            )
            .map_err(graph_storage_error)?;
        if !project_exists {
            return Err(GraphError::ProjectNotFound);
        }

        let (canvas_x, canvas_y) = match (canvas_x, canvas_y) {
            (None, None) => next_node_position(&transaction, project_id)?,
            (x, y) => (x.unwrap_or_default(), y.unwrap_or_default()),
        };

        let node = insert_project_node(
            &transaction,
            project_id,
            question,
            (canvas_x, canvas_y),
            &now,
        )?;
        transaction.commit().map_err(graph_storage_error)?;
        Ok(node)
    }

    pub fn create_linked_node(&mut self, input: CreateLinkedNodeInput) -> Result<Node, GraphError> {
        let CreateLinkedNodeInput {
            project_id,
            question,
            linked_node_id,
            edge_type,
            canvas_x,
            canvas_y,
        } = input;
        let CreateNodeInput { question, .. } = CreateNodeInput {
            project_id: project_id.clone(),
            question,
            canvas_x,
            canvas_y,
        }
        .validate()?;
        let project_uuid = Uuid::parse_str(&project_id).map_err(|_| GraphError::ProjectNotFound)?;
        let linked_id = Uuid::parse_str(&linked_node_id).map_err(|_| GraphError::NodeNotFound)?;
        let now = OffsetDateTime::now_utc()
            .format(format_description!(
                "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
            ))
            .map_err(|_| GraphError::Storage)?;

        let transaction = self.0.transaction().map_err(graph_storage_error)?;
        let project_exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                [project_uuid.to_string()],
                |row| row.get(0),
            )
            .map_err(graph_storage_error)?;
        if !project_exists {
            return Err(GraphError::ProjectNotFound);
        }
        let position = match (canvas_x, canvas_y) {
            (None, None) if edge_type == EdgeType::Prerequisite => {
                prerequisite_position(&transaction, &project_id, &linked_id.to_string())?
            }
            (None, None) => next_node_position(&transaction, project_uuid)?,
            (x, y) => (x.unwrap_or_default(), y.unwrap_or_default()),
        };
        let node = insert_project_node(&transaction, project_uuid, question, position, &now)?;
        insert_project_edge(
            &transaction,
            &project_uuid.to_string(),
            &node.id,
            &linked_id.to_string(),
            edge_type,
            &now,
        )?;
        transaction.commit().map_err(graph_storage_error)?;
        Ok(node)
    }

    pub fn update_node(&mut self, input: UpdateNodeInput) -> Result<Node, GraphError> {
        let UpdateNodeInput {
            node_id,
            question,
            notes,
        } = input.validate()?;

        let node_id = Uuid::parse_str(&node_id).map_err(|_| GraphError::NodeNotFound)?;
        let now = OffsetDateTime::now_utc()
            .format(format_description!(
                "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
            ))
            .map_err(|_| GraphError::Storage)?;

        let transaction = self.0.transaction().map_err(graph_storage_error)?;

        let node_exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM nodes WHERE id = ?1)",
                [node_id.to_string()],
                |row| row.get(0),
            )
            .map_err(graph_storage_error)?;
        if !node_exists {
            return Err(GraphError::NodeNotFound);
        }

        if let Some(ref q) = question {
            transaction
                .execute(
                    "UPDATE nodes SET question = ?1, updated_at = ?2 WHERE id = ?3",
                    params![q.trim(), now, node_id.to_string()],
                )
                .map_err(graph_storage_error)?;
        }

        if let Some(ref n) = notes {
            transaction
                .execute(
                    "UPDATE nodes SET notes = ?1, updated_at = ?2 WHERE id = ?3",
                    params![
                        if n.is_empty() { None } else { Some(n) },
                        now,
                        node_id.to_string()
                    ],
                )
                .map_err(graph_storage_error)?;
        }

        let node = transaction
            .query_row(
                "SELECT id, question, notes, created_at, updated_at,
                        mastery_level, answer_revision, mastery_revision,
                        manual_mastery_level FROM nodes WHERE id = ?1",
                [node_id.to_string()],
                read_graph_node,
            )
            .map_err(graph_storage_error)?;

        transaction.commit().map_err(graph_storage_error)?;
        Ok(node)
    }

    pub fn update_node_position(
        &mut self,
        input: UpdateNodePositionInput,
    ) -> Result<(), GraphError> {
        let UpdateNodePositionInput {
            project_id,
            node_id,
            canvas_x,
            canvas_y,
        } = input;

        let project_id = Uuid::parse_str(&project_id).map_err(|_| GraphError::ProjectNotFound)?;
        let node_id = Uuid::parse_str(&node_id).map_err(|_| GraphError::NodeNotFound)?;

        write_node_position(
            &self.0,
            &project_id.to_string(),
            &NodePosition {
                node_id: node_id.to_string(),
                canvas_x,
                canvas_y,
            },
        )
    }

    pub fn delete_node(&mut self, project_id: &str, node_id: &str) -> Result<(), GraphError> {
        let project_id = Uuid::parse_str(project_id).map_err(|_| GraphError::ProjectNotFound)?;
        let node_id = Uuid::parse_str(node_id).map_err(|_| GraphError::NodeNotFound)?;

        let transaction = self.0.transaction().map_err(graph_storage_error)?;

        let is_root: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1 AND root_node_id = ?2)",
                params![project_id.to_string(), node_id.to_string()],
                |row| row.get(0),
            )
            .map_err(graph_storage_error)?;
        if is_root {
            return Err(GraphError::InvalidEdge);
        }

        transaction
            .execute(
                "DELETE FROM project_edges WHERE project_id = ?1 AND edge_id IN (
                     SELECT e.id FROM edges e
                     WHERE e.from_node_id = ?2 OR e.to_node_id = ?2
                 )",
                params![project_id.to_string(), node_id.to_string()],
            )
            .map_err(graph_storage_error)?;

        transaction
            .execute(
                "DELETE FROM edges WHERE (from_node_id = ?1 OR to_node_id = ?1)
                 AND NOT EXISTS(SELECT 1 FROM project_edges WHERE edge_id = edges.id)",
                params![node_id.to_string()],
            )
            .map_err(graph_storage_error)?;

        let deleted = transaction
            .execute(
                "DELETE FROM project_nodes WHERE project_id = ?1 AND node_id = ?2",
                params![project_id.to_string(), node_id.to_string()],
            )
            .map_err(graph_storage_error)?;

        if deleted == 0 {
            return Err(GraphError::NodeNotFound);
        }

        ensure_connected(&transaction, &project_id.to_string())?;
        transaction.commit().map_err(graph_storage_error)?;
        Ok(())
    }

    pub fn create_edge(&mut self, input: CreateEdgeInput) -> Result<Edge, GraphError> {
        let CreateEdgeInput {
            project_id,
            from_node_id,
            to_node_id,
            edge_type,
        } = input;

        let project_id = Uuid::parse_str(&project_id).map_err(|_| GraphError::ProjectNotFound)?;
        let from_id = Uuid::parse_str(&from_node_id).map_err(|_| GraphError::NodeNotFound)?;
        let to_id = Uuid::parse_str(&to_node_id).map_err(|_| GraphError::NodeNotFound)?;

        let now = OffsetDateTime::now_utc()
            .format(format_description!(
                "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
            ))
            .map_err(|_| GraphError::Storage)?;

        let transaction = self.0.transaction().map_err(graph_storage_error)?;

        let edge = insert_project_edge(
            &transaction,
            &project_id.to_string(),
            &from_id.to_string(),
            &to_id.to_string(),
            edge_type,
            &now,
        )?;
        transaction.commit().map_err(graph_storage_error)?;
        Ok(edge)
    }

    pub fn delete_edge(&mut self, project_id: &str, edge_id: &str) -> Result<(), GraphError> {
        let project_id = Uuid::parse_str(project_id).map_err(|_| GraphError::ProjectNotFound)?;
        let edge_id = Uuid::parse_str(edge_id).map_err(|_| GraphError::EdgeNotFound)?;
        let transaction = self.0.transaction().map_err(graph_storage_error)?;

        let deleted = transaction
            .execute(
                "DELETE FROM project_edges WHERE project_id = ?1 AND edge_id = ?2",
                params![project_id.to_string(), edge_id.to_string()],
            )
            .map_err(graph_storage_error)?;

        if deleted == 0 {
            return Err(GraphError::EdgeNotFound);
        }

        transaction
            .execute(
                "DELETE FROM edges WHERE id = ?1 AND NOT EXISTS(
                     SELECT 1 FROM project_edges WHERE edge_id = ?1
                 )",
                [edge_id.to_string()],
            )
            .map_err(graph_storage_error)?;

        ensure_connected(&transaction, &project_id.to_string())?;
        transaction.commit().map_err(graph_storage_error)
    }
}

fn delete_project_rows(transaction: &rusqlite::Transaction, id: &str) -> rusqlite::Result<bool> {
    transaction.execute(
        "DELETE FROM project_setup_questions WHERE project_id = ?1",
        [id],
    )?;
    if transaction.execute("DELETE FROM projects WHERE id = ?1", [id])? == 0 {
        return Ok(false);
    }
    transaction.execute(
        "DELETE FROM edges WHERE id NOT IN (SELECT edge_id FROM project_edges)",
        [],
    )?;
    transaction.execute(
        "DELETE FROM nodes WHERE id NOT IN (SELECT node_id FROM project_nodes)",
        [],
    )?;
    Ok(true)
}

/// Every node in a project must be reachable from the root through edges of
/// either type, so edits may never leave an isolated node or component.
fn ensure_connected(
    transaction: &rusqlite::Transaction,
    project_id: &str,
) -> Result<(), GraphError> {
    let root: String = transaction
        .query_row(
            "SELECT root_node_id FROM projects WHERE id = ?1",
            [project_id],
            |row| row.get(0),
        )
        .map_err(graph_storage_error)?;
    let nodes: Vec<String> = transaction
        .prepare("SELECT node_id FROM project_nodes WHERE project_id = ?1")
        .map_err(graph_storage_error)?
        .query_map([project_id], |row| row.get(0))
        .map_err(graph_storage_error)?
        .collect::<Result<_, _>>()
        .map_err(graph_storage_error)?;
    let edges: Vec<(String, String)> = transaction
        .prepare(
            "SELECT e.from_node_id, e.to_node_id FROM edges e
             JOIN project_edges pe ON pe.edge_id = e.id WHERE pe.project_id = ?1",
        )
        .map_err(graph_storage_error)?
        .query_map([project_id], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(graph_storage_error)?
        .collect::<Result<_, _>>()
        .map_err(graph_storage_error)?;

    let mut neighbors: std::collections::HashMap<&str, Vec<&str>> =
        std::collections::HashMap::new();
    for (from, to) in &edges {
        neighbors.entry(from).or_default().push(to);
        neighbors.entry(to).or_default().push(from);
    }
    let mut seen = std::collections::HashSet::from([root.as_str()]);
    let mut stack = vec![root.as_str()];
    while let Some(node) = stack.pop() {
        for &next in neighbors.get(node).into_iter().flatten() {
            if seen.insert(next) {
                stack.push(next);
            }
        }
    }
    if nodes.iter().all(|node| seen.contains(node.as_str())) {
        Ok(())
    } else {
        Err(GraphError::WouldDisconnect)
    }
}

fn read_graph_node(row: &rusqlite::Row<'_>) -> rusqlite::Result<Node> {
    Ok(Node {
        id: row.get(0)?,
        question: row.get(1)?,
        notes: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        mastery_level: row.get(5)?,
        answer_revision: row.get(6)?,
        mastery_revision: row.get(7)?,
        manual_mastery_level: row.get(8)?,
    })
}

fn insert_project_node(
    transaction: &rusqlite::Transaction,
    project_id: Uuid,
    question: String,
    (canvas_x, canvas_y): (f64, f64),
    now: &str,
) -> Result<Node, GraphError> {
    let node_id = Uuid::new_v4().to_string();
    transaction
        .execute(
            "INSERT INTO nodes (id, question, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
            params![node_id, question, now],
        )
        .map_err(graph_storage_error)?;
    transaction
        .execute(
            "INSERT INTO project_nodes (project_id, node_id, canvas_x, canvas_y)
         VALUES (?1, ?2, ?3, ?4)",
            params![project_id.to_string(), node_id, canvas_x, canvas_y],
        )
        .map_err(graph_storage_error)?;
    Ok(Node {
        id: node_id,
        question,
        notes: None,
        mastery_level: 0,
        manual_mastery_level: None,
        answer_revision: 0,
        mastery_revision: None,
        created_at: now.to_owned(),
        updated_at: now.to_owned(),
    })
}

fn insert_project_edge(
    transaction: &rusqlite::Transaction,
    project_id: &str,
    from: &str,
    to: &str,
    edge_type: EdgeType,
    now: &str,
) -> Result<Edge, GraphError> {
    if from == to {
        return Err(GraphError::InvalidEdge);
    }

    let both_in_project: i32 = transaction
        .query_row(
            "SELECT COUNT(*) FROM project_nodes WHERE project_id = ?1 AND node_id IN (?2, ?3)",
            params![project_id, from, to],
            |row| row.get(0),
        )
        .map_err(graph_storage_error)?;
    if both_in_project != 2 {
        return Err(GraphError::NodeNotFound);
    }

    let existing = transaction
        .query_row(
            "SELECT id, created_at FROM edges
         WHERE from_node_id = ?1 AND to_node_id = ?2 AND edge_type = ?3",
            params![from, to, edge_type.as_str()],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()
        .map_err(graph_storage_error)?;
    let (id, created_at) = if let Some(existing) = existing {
        existing
    } else {
        if edge_type == EdgeType::Prerequisite && would_create_cycle(transaction, from, to)? {
            return Err(GraphError::CycleDetected);
        }
        let id = Uuid::new_v4().to_string();
        transaction
            .execute(
                "INSERT INTO edges (id, from_node_id, to_node_id, edge_type, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, from, to, edge_type.as_str(), now],
            )
            .map_err(graph_storage_error)?;
        (id, now.to_owned())
    };

    let added = transaction
        .execute(
            "INSERT INTO project_edges (project_id, edge_id) VALUES (?1, ?2)
         ON CONFLICT (project_id, edge_id) DO NOTHING",
            params![project_id, id],
        )
        .map_err(graph_storage_error)?;
    if added == 0 {
        return Err(GraphError::DuplicateEdge);
    }

    Ok(Edge {
        id,
        from_node_id: from.to_owned(),
        to_node_id: to.to_owned(),
        edge_type,
        created_at,
    })
}

// Keep existing cards fixed until Arrange. Match the card size and gaps in
// graph-layout.ts and search up and down in the column to the target's right.
fn prerequisite_position(
    transaction: &rusqlite::Transaction,
    project_id: &str,
    target_id: &str,
) -> Result<(f64, f64), GraphError> {
    let positions = read_node_positions(transaction, project_id)?;
    let target = positions
        .iter()
        .find(|pos| pos.node_id == target_id)
        .ok_or(GraphError::NodeNotFound)?;
    let x = target.canvas_x + 208.0 + 76.0;
    for offset in 0..=positions.len() + 1 {
        for direction in [1.0, -1.0] {
            let y = target.canvas_y + direction * offset as f64 * (84.0 + 40.0);
            if positions
                .iter()
                .all(|pos| (pos.canvas_x - x).abs() >= 232.0 || (pos.canvas_y - y).abs() >= 108.0)
            {
                return Ok((x, y));
            }
        }
    }
    Err(GraphError::InvalidLayout)
}

fn next_node_position(
    transaction: &rusqlite::Transaction,
    project_id: Uuid,
) -> Result<(f64, f64), GraphError> {
    const COLUMN_WIDTH: f64 = 240.0;
    const ROW_HEIGHT: f64 = 128.0;
    const COLUMNS: i32 = 3;

    let mut statement = transaction
        .prepare("SELECT canvas_x, canvas_y FROM project_nodes WHERE project_id = ?1")
        .map_err(graph_storage_error)?;
    let occupied = statement
        .query_map([project_id.to_string()], |row| {
            let x: f64 = row.get(0)?;
            let y: f64 = row.get(1)?;
            Ok((
                (x / COLUMN_WIDTH).round() as i32,
                (y / ROW_HEIGHT).round() as i32,
            ))
        })
        .map_err(graph_storage_error)?
        .collect::<Result<HashSet<_>, _>>()
        .map_err(graph_storage_error)?;

    for index in 1.. {
        let column = index % COLUMNS;
        let row = index / COLUMNS;
        if !occupied.contains(&(column, row)) {
            return Ok((
                f64::from(column) * COLUMN_WIDTH,
                f64::from(row) * ROW_HEIGHT,
            ));
        }
    }
    unreachable!("grid always has a free position")
}

fn would_create_cycle(
    transaction: &rusqlite::Transaction,
    from: &str,
    to: &str,
) -> Result<bool, GraphError> {
    let mut visited = HashSet::new();
    let mut stack = vec![to.to_string()];

    while let Some(current) = stack.pop() {
        if current == from {
            return Ok(true);
        }

        if visited.contains(&current) {
            continue;
        }
        visited.insert(current.clone());

        let mut stmt = transaction
            .prepare(
                "SELECT to_node_id FROM edges
                     WHERE from_node_id = ?1 AND edge_type = 'prerequisite'",
            )
            .map_err(graph_storage_error)?;
        let neighbors = stmt
            .query_map([&current], |row| row.get::<_, String>(0))
            .map_err(graph_storage_error)?;

        for neighbor in neighbors {
            stack.push(neighbor.map_err(graph_storage_error)?);
        }
    }

    Ok(false)
}

fn storage_error(_error: rusqlite::Error) -> ProjectError {
    ProjectError::Storage
}

fn graph_storage_error(_error: rusqlite::Error) -> GraphError {
    GraphError::Storage
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_and_its_root_survive_reopening_the_database() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut store = ProjectStore::open(&path).unwrap();
        assert!(store.list().unwrap().is_empty());
        let project = store
            .create(
                CreateProjectInput {
                    title: "  How do tides work? ".into(),
                    goal: Some(" Explain spring tides. ".into()),
                },
                false,
            )
            .unwrap();

        drop(store);
        let store = ProjectStore::open(&path).unwrap();
        let listed = store.list().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].title, "How do tides work?");
        let reopened = store.get(&listed[0].id).unwrap();
        assert_eq!(reopened, project);
        assert_eq!(reopened.goal.as_deref(), Some("Explain spring tides."));
        assert_eq!(reopened.root.question, reopened.title);
    }

    #[test]
    fn graph_operations_survive_reopening() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut store = ProjectStore::open(&path).unwrap();

        let project = store
            .create(
                CreateProjectInput {
                    title: "Graph test".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();

        let node1 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 1".into(),
                canvas_x: Some(100.0),
                canvas_y: Some(200.0),
            })
            .unwrap();

        let node2 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 2".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        store
            .update_node_position(UpdateNodePositionInput {
                project_id: project.id.clone(),
                node_id: node1.id.clone(),
                canvas_x: 123.0,
                canvas_y: 456.0,
            })
            .unwrap();

        store
            .update_node(UpdateNodeInput {
                node_id: node1.id.clone(),
                question: None,
                notes: Some("Test notes".into()),
            })
            .unwrap();

        let edge = store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node1.id.clone(),
                to_node_id: node2.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();

        let related = store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node1.id.clone(),
                to_node_id: node2.id.clone(),
                edge_type: EdgeType::Related,
            })
            .unwrap();
        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node2.id.clone(),
                to_node_id: project.root.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();
        store.delete_edge(&project.id, &related.id).unwrap();

        drop(store);
        let store = ProjectStore::open(&path).unwrap();

        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 3);
        assert_eq!(graph.edges.len(), 2);

        let retrieved_node1 = graph.nodes.iter().find(|n| n.id == node1.id).unwrap();
        assert_eq!(retrieved_node1.notes.as_deref(), Some("Test notes"));

        let retrieved_pos1 = graph
            .positions
            .iter()
            .find(|p| p.node_id == node1.id)
            .unwrap();
        assert_eq!(retrieved_pos1.canvas_x, 123.0);
        assert_eq!(retrieved_pos1.canvas_y, 456.0);
        let retrieved_pos2 = graph
            .positions
            .iter()
            .find(|p| p.node_id == node2.id)
            .unwrap();
        assert_ne!(
            (retrieved_pos2.canvas_x, retrieved_pos2.canvas_y),
            (0.0, 0.0)
        );

        let retrieved_edge = &graph.edges[0];
        assert_eq!(retrieved_edge.id, edge.id);
        assert_eq!(retrieved_edge.edge_type, EdgeType::Prerequisite);
    }

    #[test]
    fn prerequisite_cycles_are_rejected() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Cycle test".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();

        let node1 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 1".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        let node2 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 2".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        let node3 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 3".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node1.id.clone(),
                to_node_id: node2.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();

        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node2.id.clone(),
                to_node_id: node3.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();

        let result = store.create_edge(CreateEdgeInput {
            project_id: project.id.clone(),
            from_node_id: node3.id.clone(),
            to_node_id: node1.id.clone(),
            edge_type: EdgeType::Prerequisite,
        });

        assert_eq!(result, Err(GraphError::CycleDetected));

        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.edges.len(), 2);
    }

    #[test]
    fn related_edges_allow_cycles() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Related edges test".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();

        let node1 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 1".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        let node2 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 2".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node1.id.clone(),
                to_node_id: node2.id.clone(),
                edge_type: EdgeType::Related,
            })
            .unwrap();

        let result = store.create_edge(CreateEdgeInput {
            project_id: project.id.clone(),
            from_node_id: node2.id.clone(),
            to_node_id: node1.id.clone(),
            edge_type: EdgeType::Related,
        });

        assert!(result.is_ok());

        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.edges.len(), 2);
    }

    #[test]
    fn deleting_node_removes_its_edges() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Delete test".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();

        let node1 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 1".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        let node2 = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Node 2".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();

        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node1.id.clone(),
                to_node_id: node2.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();

        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node2.id.clone(),
                to_node_id: project.root.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();
        store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node1.id.clone(),
                to_node_id: project.root.id.clone(),
                edge_type: EdgeType::Related,
            })
            .unwrap();

        store.delete_node(&project.id, &node1.id).unwrap();

        let graph = store.get_graph(&project.id).unwrap();
        assert_eq!(graph.nodes.len(), 2);
        assert_eq!(graph.edges.len(), 1);
        assert!(
            graph
                .edges
                .iter()
                .all(|edge| edge.from_node_id != node1.id && edge.to_node_id != node1.id)
        );
    }

    #[test]
    fn graphs_stay_connected() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Connected".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();
        let linked = |store: &mut ProjectStore, question: &str, to: &str| {
            store
                .create_linked_node(CreateLinkedNodeInput {
                    project_id: project.id.clone(),
                    question: question.into(),
                    linked_node_id: to.into(),
                    edge_type: EdgeType::Prerequisite,
                    canvas_x: None,
                    canvas_y: None,
                })
                .unwrap()
        };
        let middle = linked(&mut store, "Middle", &project.root.id);
        let leaf = linked(&mut store, "Leaf", &middle.id);

        assert_eq!(
            store.create_linked_node(CreateLinkedNodeInput {
                project_id: project.id.clone(),
                question: "Ghost".into(),
                linked_node_id: Uuid::new_v4().to_string(),
                edge_type: EdgeType::Prerequisite,
                canvas_x: None,
                canvas_y: None,
            }),
            Err(GraphError::NodeNotFound)
        );
        assert_eq!(store.get_graph(&project.id).unwrap().nodes.len(), 3);

        assert_eq!(
            store.delete_node(&project.id, &middle.id),
            Err(GraphError::WouldDisconnect)
        );
        let bridge_edge = store
            .get_graph(&project.id)
            .unwrap()
            .edges
            .into_iter()
            .find(|edge| edge.from_node_id == middle.id)
            .unwrap();
        assert_eq!(
            store.delete_edge(&project.id, &bridge_edge.id),
            Err(GraphError::WouldDisconnect)
        );
        assert_eq!(store.get_graph(&project.id).unwrap().edges.len(), 2);

        store.delete_node(&project.id, &leaf.id).unwrap();
        store.delete_node(&project.id, &middle.id).unwrap();
        assert_eq!(store.get_graph(&project.id).unwrap().nodes.len(), 1);
    }

    #[test]
    fn root_node_cannot_be_deleted() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Root test".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();

        let result = store.delete_node(&project.id, &project.root.id);
        assert_eq!(result, Err(GraphError::InvalidEdge));
    }

    #[test]
    fn invalid_and_failed_creates_leave_no_partial_data() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        assert_eq!(
            store.create(
                CreateProjectInput {
                    title: " ".into(),
                    goal: None
                },
                false
            ),
            Err(ProjectError::InvalidTitle)
        );
        assert_eq!(
            store.create(
                CreateProjectInput {
                    title: "Tides".into(),
                    goal: Some("x".repeat(1001))
                },
                false
            ),
            Err(ProjectError::InvalidGoal)
        );

        store
            .0
            .execute_batch(
                "CREATE TRIGGER reject_membership BEFORE INSERT ON project_nodes
             BEGIN SELECT RAISE(ABORT, 'test write failure'); END;",
            )
            .unwrap();
        assert_eq!(
            store.create(
                CreateProjectInput {
                    title: "Tides".into(),
                    goal: None
                },
                false
            ),
            Err(ProjectError::Storage)
        );
        assert!(store.list().unwrap().is_empty());
        let nodes: i64 = store
            .0
            .query_row("SELECT count(*) FROM nodes", [], |row| row.get(0))
            .unwrap();
        assert_eq!(nodes, 0);
        assert_eq!(store.get("unknown"), Err(ProjectError::NotFound));
    }

    #[test]
    fn pinning_editing_and_deleting_projects_preserve_shared_nodes() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        let first = store
            .create(
                CreateProjectInput {
                    title: "Project One".into(),
                    goal: Some("Initial goal".into()),
                },
                false,
            )
            .unwrap();
        let second = store
            .create(
                CreateProjectInput {
                    title: "Project Two".into(),
                    goal: None,
                },
                true,
            )
            .unwrap();

        let shared = store
            .create_node(CreateNodeInput {
                project_id: first.id.clone(),
                question: "Shared canonical node".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();
        let exclusive = store
            .create_node(CreateNodeInput {
                project_id: first.id.clone(),
                question: "Exclusive node".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();
        store
            .create_edge(CreateEdgeInput {
                project_id: first.id.clone(),
                from_node_id: shared.id.clone(),
                to_node_id: exclusive.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();

        // Share canonical node with second project + add a setup question reference.
        store
            .0
            .execute(
                "INSERT INTO project_nodes (project_id, node_id) VALUES (?1, ?2)",
                params![second.id, shared.id],
            )
            .unwrap();
        store
            .0
            .execute(
                "INSERT INTO project_setup_questions (project_id, node_id, position) VALUES (?1, ?2, 0)",
                params![first.id, exclusive.id],
            )
            .unwrap();

        // Pinning floats `first` above `second` without changing `updated_at`.
        let pinned = store.set_project_pinned(&first.id, true).unwrap();
        assert!(pinned.pinned);
        assert_eq!(pinned.node_count, 3);
        assert_eq!(pinned.updated_at, first.updated_at);
        let listed = store.list().unwrap();
        assert_eq!(listed[0].id, first.id);
        assert_eq!(listed[1].id, second.id);

        // Editing updates title and goal while preserving canonical root question & shared nodes.
        let edited = store
            .update_project(UpdateProjectInput {
                id: first.id.clone(),
                title: "  Renamed Project One ".into(),
                goal: Some("  Updated goal ".into()),
            })
            .unwrap();
        assert_eq!(edited.title, "Renamed Project One");
        assert_eq!(edited.goal.as_deref(), Some("Updated goal"));
        assert!(edited.pinned);
        assert_eq!(edited.root.question, "Project One");

        // Deleting `first` removes exclusive nodes/edges/setup rows and preserves `shared` in `second`.
        store.delete_project(&first.id).unwrap();
        assert_eq!(store.get(&first.id), Err(ProjectError::NotFound));
        assert_eq!(store.delete_project(&first.id), Err(ProjectError::NotFound));

        let remaining = store.list().unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, second.id);
        assert_eq!(remaining[0].node_count, 2);

        let second_graph = store.get_graph(&second.id).unwrap();
        assert!(second_graph.nodes.iter().any(|n| n.id == shared.id));
        assert!(!second_graph.nodes.iter().any(|n| n.id == exclusive.id));

        let total_nodes: i64 = store
            .0
            .query_row("SELECT COUNT(*) FROM nodes", [], |row| row.get(0))
            .unwrap();
        assert_eq!(total_nodes, 2); // second.root + shared
    }
}
