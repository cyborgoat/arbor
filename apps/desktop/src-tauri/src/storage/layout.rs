use super::{ProjectStore, graph_storage_error};
use crate::graph::{GraphError, LayoutRoute, NodePosition, SaveGraphLayoutInput};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

pub(super) fn read_node_positions(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<NodePosition>, GraphError> {
    let mut statement = connection
        .prepare("SELECT node_id, canvas_x, canvas_y FROM project_nodes WHERE project_id = ?1")
        .map_err(graph_storage_error)?;
    statement
        .query_map([project_id], |row| {
            Ok(NodePosition {
                node_id: row.get(0)?,
                canvas_x: row.get(1)?,
                canvas_y: row.get(2)?,
            })
        })
        .map_err(graph_storage_error)?
        .collect::<Result<_, _>>()
        .map_err(graph_storage_error)
}

pub(super) fn write_node_position(
    connection: &Connection,
    project_id: &str,
    position: &NodePosition,
) -> Result<(), GraphError> {
    let updated = connection
        .execute(
            "UPDATE project_nodes SET canvas_x = ?1, canvas_y = ?2
             WHERE project_id = ?3 AND node_id = ?4",
            params![
                position.canvas_x,
                position.canvas_y,
                project_id,
                position.node_id
            ],
        )
        .map_err(graph_storage_error)?;
    if updated == 0 {
        return Err(GraphError::NodeNotFound);
    }
    Ok(())
}

pub(super) fn load_layout_routes(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<LayoutRoute>, GraphError> {
    let encoded: Option<String> = connection
        .query_row(
            "SELECT routes_json FROM project_layout_routes WHERE project_id = ?1",
            [project_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(graph_storage_error)?;
    match encoded {
        Some(encoded) => serde_json::from_str(&encoded).map_err(|_| GraphError::Storage),
        None => Ok(Vec::new()),
    }
}

fn position_map(positions: &[NodePosition]) -> Result<HashMap<&str, &NodePosition>, GraphError> {
    let mut result = HashMap::new();
    for position in positions {
        if !position.canvas_x.is_finite()
            || !position.canvas_y.is_finite()
            || result.insert(position.node_id.as_str(), position).is_some()
        {
            return Err(GraphError::InvalidLayout);
        }
    }
    Ok(result)
}

fn prerequisite_ids(
    connection: &Connection,
    project_id: &str,
) -> Result<HashSet<String>, GraphError> {
    let mut statement = connection
        .prepare(
            "SELECT pe.edge_id FROM project_edges pe JOIN edges e ON e.id = pe.edge_id
             WHERE pe.project_id = ?1 AND e.edge_type = 'prerequisite'",
        )
        .map_err(graph_storage_error)?;
    statement
        .query_map([project_id], |row| row.get(0))
        .map_err(graph_storage_error)?
        .collect::<Result<_, _>>()
        .map_err(graph_storage_error)
}

fn same_coordinate(expected: f64, current: f64) -> bool {
    // IPC can round the last few bits of a saved floating-point coordinate.
    (expected - current).abs() <= 4.0 * f64::EPSILON * current.abs().max(1.0)
}

impl ProjectStore {
    pub fn save_graph_layout(&mut self, input: SaveGraphLayoutInput) -> Result<(), GraphError> {
        let project_id = Uuid::parse_str(&input.project_id)
            .map_err(|_| GraphError::ProjectNotFound)?
            .to_string();
        let expected = position_map(&input.expected_positions)?;
        let arranged = position_map(&input.positions)?;
        if expected.is_empty()
            || arranged.len() != expected.len()
            || !arranged.keys().all(|id| expected.contains_key(id))
        {
            return Err(GraphError::InvalidLayout);
        }
        let mut route_ids = HashSet::new();
        for route in &input.routes {
            if !route_ids.insert(route.edge_id.as_str())
                || route.points.len() < 2
                || route
                    .points
                    .iter()
                    .any(|point| !point.x.is_finite() || !point.y.is_finite())
            {
                return Err(GraphError::InvalidLayout);
            }
        }

        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(graph_storage_error)?;
        let current = read_node_positions(&transaction, &project_id)?;
        if current.len() != expected.len()
            || !current.iter().all(|position| {
                expected
                    .get(position.node_id.as_str())
                    .is_some_and(|prior| {
                        same_coordinate(prior.canvas_x, position.canvas_x)
                            && same_coordinate(prior.canvas_y, position.canvas_y)
                    })
            })
        {
            return Err(GraphError::LayoutChanged);
        }
        let prerequisites = prerequisite_ids(&transaction, &project_id)?;
        if prerequisites.len() != route_ids.len()
            || !route_ids.iter().all(|id| prerequisites.contains(*id))
        {
            return Err(GraphError::LayoutChanged);
        }

        for position in &input.positions {
            write_node_position(&transaction, &project_id, position)?;
        }
        let routes_json = serde_json::to_string(&input.routes).map_err(|_| GraphError::Storage)?;
        transaction
            .execute(
                "INSERT INTO project_layout_routes (project_id, routes_json) VALUES (?1, ?2)
                 ON CONFLICT(project_id) DO UPDATE SET routes_json = excluded.routes_json",
                params![project_id, routes_json],
            )
            .map_err(graph_storage_error)?;
        transaction.commit().map_err(graph_storage_error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::graph::{
        CreateEdgeInput, CreateNodeInput, EdgeType, LayoutPoint, UpdateNodePositionInput,
    };
    use crate::projects::CreateProjectInput;

    #[test]
    fn graph_layout_is_atomic_and_survives_reopening() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let mut store = ProjectStore::open(&path).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Layout test".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();
        let node = store
            .create_node(CreateNodeInput {
                project_id: project.id.clone(),
                question: "Prerequisite".into(),
                canvas_x: None,
                canvas_y: None,
            })
            .unwrap();
        let prerequisite = store
            .create_edge(CreateEdgeInput {
                project_id: project.id.clone(),
                from_node_id: node.id.clone(),
                to_node_id: project.root.id.clone(),
                edge_type: EdgeType::Prerequisite,
            })
            .unwrap();

        let layout = |expected_positions: Vec<NodePosition>, offset: f64| SaveGraphLayoutInput {
            project_id: project.id.clone(),
            positions: expected_positions
                .iter()
                .map(|position| NodePosition {
                    node_id: position.node_id.clone(),
                    canvas_x: position.canvas_x + offset,
                    canvas_y: position.canvas_y + offset,
                })
                .collect(),
            expected_positions,
            routes: vec![LayoutRoute {
                edge_id: prerequisite.id.clone(),
                points: vec![
                    LayoutPoint { x: offset, y: 0.0 },
                    LayoutPoint { x: offset, y: 20.0 },
                ],
            }],
        };

        let original = store.get_graph(&project.id).unwrap();
        assert!(original.layout_routes.is_empty());
        store
            .save_graph_layout(layout(original.positions, 12.0))
            .unwrap();
        let arranged = store.get_graph(&project.id).unwrap();
        assert_eq!(arranged.layout_routes[0].points[0].x, 12.0);

        store
            .0
            .execute_batch(
                "CREATE TEMP TRIGGER fail_route_save BEFORE INSERT ON project_layout_routes
             BEGIN SELECT RAISE(ABORT, 'test route save failure'); END;",
            )
            .unwrap();
        let before = store.get_graph(&project.id).unwrap();
        assert_eq!(
            store.save_graph_layout(layout(before.positions, 20.0)),
            Err(GraphError::Storage)
        );

        drop(store);
        let mut store = ProjectStore::open(&path).unwrap();
        let reopened = store.get_graph(&project.id).unwrap();
        assert_eq!(reopened, arranged);

        store
            .update_node_position(UpdateNodePositionInput {
                project_id: project.id.clone(),
                node_id: node.id,
                canvas_x: 42.0,
                canvas_y: 30.0,
            })
            .unwrap();
        let moved = store.get_graph(&project.id).unwrap();
        assert!(moved.layout_routes.is_empty());
        assert_eq!(
            store.save_graph_layout(layout(reopened.positions, 20.0)),
            Err(GraphError::LayoutChanged)
        );
        assert_eq!(store.get_graph(&project.id).unwrap(), moved);

        store
            .save_graph_layout(layout(moved.positions, 20.0))
            .unwrap();
        let before_delete = store.get_graph(&project.id).unwrap();
        store.delete_edge(&project.id, &prerequisite.id).unwrap();
        assert_eq!(
            store.save_graph_layout(layout(before_delete.positions, 30.0)),
            Err(GraphError::LayoutChanged)
        );
        assert!(
            store
                .get_graph(&project.id)
                .unwrap()
                .layout_routes
                .is_empty()
        );
    }
}
