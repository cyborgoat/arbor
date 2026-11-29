use std::{path::Path, time::Duration};

use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use time::{OffsetDateTime, macros::format_description};
use uuid::Uuid;

use crate::projects::{CreateProjectInput, Project, ProjectError, ProjectSummary, RootNode};

const MIGRATIONS: &[&str] = &[include_str!("../migrations/0001_project_library.sql")];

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

    pub fn create(&mut self, input: CreateProjectInput) -> Result<Project, ProjectError> {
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
                "INSERT INTO projects (id, title, goal, root_node_id, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                params![id, title, goal, root.id, now],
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
            root,
            created_at: now.clone(),
            updated_at: now,
        })
    }

    pub fn list(&self) -> Result<Vec<ProjectSummary>, ProjectError> {
        let mut statement = self
            .0
            .prepare("SELECT id, title, updated_at FROM projects ORDER BY updated_at DESC, id")
            .map_err(storage_error)?;
        let rows = statement
            .query_map([], |row| {
                Ok(ProjectSummary {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            })
            .map_err(storage_error)?;
        rows.collect::<Result<_, _>>().map_err(storage_error)
    }

    pub fn get(&self, id: &str) -> Result<Project, ProjectError> {
        let id = Uuid::parse_str(id).map_err(|_| ProjectError::NotFound)?;
        self.0
            .query_row(
                "SELECT p.id, p.title, p.goal, n.id, n.question, p.created_at, p.updated_at
                 FROM projects p JOIN nodes n ON n.id = p.root_node_id WHERE p.id = ?1",
                [id.to_string()],
                |row| {
                    Ok(Project {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        goal: row.get(2)?,
                        root: RootNode {
                            id: row.get(3)?,
                            question: row.get(4)?,
                        },
                        created_at: row.get(5)?,
                        updated_at: row.get(6)?,
                    })
                },
            )
            .optional()
            .map_err(storage_error)?
            .ok_or(ProjectError::NotFound)
    }
}

fn storage_error(_error: rusqlite::Error) -> ProjectError {
    ProjectError::Storage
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
            .create(CreateProjectInput {
                title: "  How do tides work? ".into(),
                goal: Some(" Explain spring tides. ".into()),
            })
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
    fn invalid_and_failed_creates_leave_no_partial_data() {
        let mut store = ProjectStore::open(Path::new(":memory:")).unwrap();
        assert_eq!(
            store.create(CreateProjectInput {
                title: " ".into(),
                goal: None
            }),
            Err(ProjectError::InvalidTitle)
        );
        assert_eq!(
            store.create(CreateProjectInput {
                title: "Tides".into(),
                goal: Some("x".repeat(1001))
            }),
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
            store.create(CreateProjectInput {
                title: "Tides".into(),
                goal: None
            }),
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
}
