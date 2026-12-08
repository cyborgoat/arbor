use std::{fs::File, io::Write, path::Path};

use serde_json::{Value, json};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

use super::*;
use crate::{
    attachments::{AttachmentNode, AttachmentRef, ImportFile},
    graph::{
        CreateEdgeInput, CreateLinkedNodeInput, CreateNodeInput, LayoutPoint, LayoutRoute,
        SaveGraphLayoutInput, UpdateNodeInput,
    },
    learning::{AssessmentFeedback, RubricScores, SaveAnswerInput, SetManualMasteryInput},
    projects::{CreateProjectInput, UpdateProjectInput},
    proposals::{AcceptProposalInput, ModelProposal, ModelSuggestion, ProposalDecision},
    setup::ProjectSetup,
};

fn project(store: &mut ProjectStore, title: &str, guided: bool) -> Project {
    store
        .create(
            CreateProjectInput {
                title: title.to_owned(),
                goal: Some("Explain the mechanism".to_owned()),
            },
            guided,
        )
        .unwrap()
}

fn prerequisite(store: &mut ProjectStore, project: &Project) -> String {
    store
        .create_linked_node(CreateLinkedNodeInput {
            project_id: project.id.clone(),
            question: "What is a spring tide?".into(),
            linked_node_id: project.root.id.clone(),
            edge_type: EdgeType::Prerequisite,
            canvas_x: Some(100.0),
            canvas_y: Some(-40.0),
        })
        .unwrap()
        .id
}

fn import(store: &mut ProjectStore, file: &Path, destination: ImportDestination<'_>) -> Project {
    let mut bundle = StagedBundle::open(file).unwrap();
    let ImportOutcome::Imported(project) = store.import_bundle(&mut bundle, destination).unwrap()
    else {
        panic!("expected an imported project");
    };
    project
}

fn attach(store: &mut ProjectStore, project_id: &str, node_id: &str, filename: &str) {
    let node = AttachmentNode {
        project_id: project_id.to_owned(),
        node_id: node_id.to_owned(),
    };
    store
        .add_attachment(
            &node,
            ImportFile::markdown_note(filename.into(), "# Tide charts").unwrap(),
        )
        .unwrap();
}

#[test]
fn round_trip_preserves_graph_learning_and_attachment_bytes_across_restart() {
    let directory = tempfile::tempdir().unwrap();
    let mut source = ProjectStore::open(&directory.path().join("source.sqlite3")).unwrap();
    let project = project(&mut source, "How do tides work?", false);
    let child_id = prerequisite(&mut source, &project);
    source
        .create_node(CreateNodeInput {
            project_id: project.id.clone(),
            question: "A legacy disconnected node".into(),
            canvas_x: None,
            canvas_y: None,
        })
        .unwrap();
    source
        .update_node(UpdateNodeInput {
            node_id: child_id.clone(),
            question: None,
            notes: Some("Check during a new moon.".into()),
        })
        .unwrap();
    source.set_project_pinned(&project.id, true).unwrap();

    let answer = source
        .save_answer(SaveAnswerInput {
            node_id: child_id.clone(),
            text: "The Sun and Moon align.".into(),
        })
        .unwrap();
    let context = source
        .assessment_context(&child_id, answer.revision)
        .unwrap();
    source
        .stage_assessment(
            Uuid::new_v4(),
            &context,
            "test-model",
            AssessmentFeedback {
                proposed_level: 2,
                evidence: "Sun and Moon align".into(),
                feedback: "Explain the combined gravitational effect.".into(),
                rubric: RubricScores {
                    correctness: 2,
                    completeness: 1,
                    reasoning: 1,
                    application: 0,
                    misconceptions: 3,
                },
            },
        )
        .unwrap();
    source
        .save_answer(SaveAnswerInput {
            node_id: child_id.clone(),
            text: "The combined pull increases the tidal range.".into(),
        })
        .unwrap();
    source
        .set_manual_mastery(SetManualMasteryInput {
            node_id: child_id.clone(),
            mastery_level: Some(3),
        })
        .unwrap();

    let graph = source.get_graph(&project.id).unwrap();
    let edge_id = graph.edges[0].id.clone();
    let points = vec![
        LayoutPoint { x: 1.0, y: 2.0 },
        LayoutPoint { x: 3.0, y: 4.0 },
    ];
    let positions = graph
        .positions
        .iter()
        .map(|position| NodePosition {
            node_id: position.node_id.clone(),
            canvas_x: position.canvas_x,
            canvas_y: position.canvas_y,
        })
        .collect();
    source
        .save_graph_layout(SaveGraphLayoutInput {
            project_id: project.id.clone(),
            center_node_id: child_id.clone(),
            expected_center_node_id: project.root.id.clone(),
            expected_edge_ids: vec![edge_id.clone()],
            expected_positions: graph.positions,
            positions,
            routes: vec![LayoutRoute {
                edge_id: edge_id.clone(),
                points: points.clone(),
            }],
        })
        .unwrap();

    attach(&mut source, &project.id, &project.root.id, "chart.md");
    attach(&mut source, &project.id, &child_id, "spring-tide.md");
    let archive_path = directory.path().join("tides.arbor");
    source
        .export_bundle(&project.id, File::create(&archive_path).unwrap())
        .unwrap();

    let archive = zip::ZipArchive::new(File::open(&archive_path).unwrap()).unwrap();
    assert_eq!(archive.len(), 2);

    let destination_path = directory.path().join("destination.sqlite3");
    let mut destination = ProjectStore::open(&destination_path).unwrap();
    let imported = import(&mut destination, &archive_path, ImportDestination::Original);
    drop(destination);

    let destination = ProjectStore::open(&destination_path).unwrap();
    assert_eq!(destination.list().unwrap()[0].id, project.id);
    assert_eq!(destination.get(&imported.id).unwrap(), imported);
    assert_eq!(imported.goal, project.goal);
    assert_eq!(imported.created_at, project.created_at);
    assert!(imported.pinned);
    assert_ne!(imported.root.id, project.root.id);
    let graph = destination.get_graph(&imported.id).unwrap();
    assert_eq!(graph.nodes.len(), 3);
    let child = graph
        .nodes
        .iter()
        .find(|node| node.question == "What is a spring tide?")
        .unwrap();
    assert_ne!(child.id, child_id);
    assert_eq!(child.notes.as_deref(), Some("Check during a new moon."));
    assert_eq!(graph.center_node_id, child.id);
    assert_eq!(graph.edges[0].from_node_id, child.id);
    assert_eq!(graph.edges[0].to_node_id, imported.root.id);
    assert_ne!(graph.edges[0].id, edge_id);
    assert_eq!(graph.layout_routes[0].edge_id, graph.edges[0].id);
    assert_eq!(graph.layout_routes[0].points, points);
    let position = graph
        .positions
        .iter()
        .find(|position| position.node_id == child.id)
        .unwrap();
    assert_eq!((position.canvas_x, position.canvas_y), (100.0, -40.0));

    let learning = destination.node_learning(&child.id).unwrap();
    assert_eq!(
        learning.answer.text,
        "The combined pull increases the tidal range."
    );
    assert_eq!(learning.answer.mastery_level, 3);
    assert_eq!(learning.answer.manual_mastery_level, Some(3));
    assert_eq!(learning.answer.assessed_mastery_level, 2);
    assert_eq!(learning.answer.mastery_revision, Some(answer.revision));
    assert_eq!(learning.assessments[0].model, "test-model");
    assert_eq!(
        learning.assessments[0].answer_text,
        "The Sun and Moon align."
    );
    let root_ref = AttachmentNode {
        project_id: imported.id.clone(),
        node_id: imported.root.id,
    };
    let child_ref = AttachmentNode {
        project_id: imported.id,
        node_id: child.id.clone(),
    };
    let root_files = destination.list_attachments(&root_ref).unwrap();
    let child_files = destination.list_attachments(&child_ref).unwrap();
    assert_eq!(root_files[0].filename, "chart.md");
    assert_eq!(child_files[0].filename, "spring-tide.md");
    assert_eq!(root_files[0].id, child_files[0].id);
    let item = AttachmentRef {
        node: child_ref,
        material_id: child_files[0].id.clone(),
    };
    assert_eq!(
        destination.attachment_bytes(&item).unwrap(),
        b"# Tide charts"
    );
}

#[test]
fn collision_allows_copy_or_atomic_replacement_and_preserves_shared_membership() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
    let original = project(&mut store, "Tides in the bundle", false);
    let child_id = prerequisite(&mut store, &original);
    attach(&mut store, &original.id, &child_id, "shared.md");
    let other = project(&mut store, "Navigation", false);
    store
        .0
        .execute(
            "INSERT INTO project_nodes (project_id, node_id) VALUES (?1, ?2), (?1, ?3)",
            params![other.id, original.root.id, child_id],
        )
        .unwrap();
    store.0.execute(
        "INSERT INTO project_edges (project_id, edge_id) SELECT ?1, edge_id FROM project_edges WHERE project_id = ?2",
        params![other.id, original.id],
    ).unwrap();
    store
        .create_edge(CreateEdgeInput {
            project_id: other.id.clone(),
            from_node_id: other.root.id.clone(),
            to_node_id: original.root.id.clone(),
            edge_type: EdgeType::Related,
        })
        .unwrap();

    let archive_path = directory.path().join("tides.arbor");
    store
        .export_bundle(&original.id, File::create(&archive_path).unwrap())
        .unwrap();
    store
        .update_project(UpdateProjectInput {
            id: original.id.clone(),
            title: "Local changes".into(),
            goal: None,
        })
        .unwrap();
    let mut bundle = StagedBundle::open(&archive_path).unwrap();
    let outcome = store
        .import_bundle(&mut bundle, ImportDestination::Original)
        .unwrap();
    let ImportOutcome::Conflict {
        title,
        root_node_id,
    } = outcome
    else {
        panic!("expected a conflict")
    };
    assert_eq!(title, "Local changes");
    assert_eq!(store.list().unwrap().len(), 2);

    let copy = import(&mut store, &archive_path, ImportDestination::Copy);
    assert_ne!(copy.id, original.id);
    assert_ne!(copy.root.id, original.root.id);
    assert_eq!(copy.title, original.title);

    store
        .0
        .execute_batch(
            "CREATE TEMP TRIGGER reject_bundle_link BEFORE INSERT ON node_materials
         BEGIN SELECT RAISE(ABORT, 'test rollback'); END;",
        )
        .unwrap();
    let expected_root = &root_node_id;
    assert!(matches!(
        store.import_bundle(&mut bundle, ImportDestination::Replace { expected_root }),
        Err(BundleError::Storage),
    ));
    assert_eq!(store.get(&original.id).unwrap().title, "Local changes");
    assert_eq!(store.get_graph(&original.id).unwrap().nodes.len(), 2);
    store
        .0
        .execute_batch("DROP TRIGGER reject_bundle_link;")
        .unwrap();

    let restored = import(
        &mut store,
        &archive_path,
        ImportDestination::Replace { expected_root },
    );
    assert_eq!(restored.id, original.id);
    assert_eq!(restored.title, original.title);
    assert_ne!(restored.root.id, original.root.id);
    assert_eq!(store.get_graph(&restored.id).unwrap().nodes.len(), 2);
    assert_eq!(store.get_graph(&other.id).unwrap().edges.len(), 2);
    let shared = AttachmentNode {
        project_id: other.id,
        node_id: child_id,
    };
    assert_eq!(
        store.list_attachments(&shared).unwrap()[0].filename,
        "shared.md"
    );
    assert_eq!(store.list().unwrap().len(), 3);
    assert!(matches!(
        store.import_bundle(&mut bundle, ImportDestination::Replace { expected_root }),
        Err(BundleError::ProjectChanged),
    ));
}

#[test]
fn pending_setup_preview_and_answer_checklist_can_resume() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
    let guided = project(&mut store, "Tidal effects", true);
    let context = store.setup_proposal_context(&guided.id).unwrap();
    let proposal = store
        .stage_graph_proposal(
            Uuid::new_v4(),
            &context,
            "test-model",
            ModelProposal {
                suggestions: [
                    "What is gravity?",
                    "What is a tide?",
                    "Which planets have moons?",
                    "What is an orbit?",
                ]
                .into_iter()
                .map(|question| ModelSuggestion {
                    question: question.into(),
                    rationale: "Build the foundations.".into(),
                })
                .collect(),
            },
        )
        .unwrap();
    let path = directory.path().join("setup.arbor");
    store
        .export_bundle(&guided.id, File::create(&path).unwrap())
        .unwrap();

    let review = import(&mut store, &path, ImportDestination::Copy);
    let ProjectSetup::Questions {
        proposal: Some(restored),
    } = store.get_project_setup(&review.id).unwrap()
    else {
        panic!("expected the imported review");
    };
    assert_ne!(restored.id, proposal.id);
    assert_eq!(restored.suggestions.len(), proposal.suggestions.len());
    store
        .accept_graph_proposal(AcceptProposalInput {
            proposal_id: restored.id,
            decisions: restored
                .suggestions
                .into_iter()
                .take(2)
                .map(|suggestion| ProposalDecision::Create {
                    suggestion_id: suggestion.id,
                    question: suggestion.question,
                })
                .collect(),
        })
        .unwrap();

    let ProjectSetup::Answers { questions } = store.get_project_setup(&review.id).unwrap() else {
        panic!("expected the answer checklist");
    };
    store
        .save_answer(SaveAnswerInput {
            node_id: questions[0].node_id.clone(),
            text: "An attraction between masses.".into(),
        })
        .unwrap();
    store
        .export_bundle(&review.id, File::create(&path).unwrap())
        .unwrap();
    let answers = import(&mut store, &path, ImportDestination::Copy);
    let ProjectSetup::Answers {
        questions: restored,
    } = store.get_project_setup(&answers.id).unwrap()
    else {
        panic!("expected an imported checklist");
    };
    assert_eq!(restored.len(), 2);
    assert_eq!(restored[0].question, questions[0].question);
    assert!(restored[0].answered);
    assert!(!restored[1].answered);
    assert_ne!(restored[0].node_id, questions[0].node_id);
}

fn repack(path: &Path, manifest: &Value, file: &str, bytes: &[u8]) {
    let mut archive = ZipWriter::new(File::create(path).unwrap());
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    archive.start_file("project.json", options).unwrap();
    serde_json::to_writer(&mut archive, manifest).unwrap();
    archive.start_file(file, options).unwrap();
    archive.write_all(bytes).unwrap();
    archive.finish().unwrap();
}

#[test]
fn rejects_bad_versions_graphs_and_attachment_hashes_before_import() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = ProjectStore::open(&directory.path().join("arbor.sqlite3")).unwrap();
    let project = project(&mut store, "Tides", false);
    let child = prerequisite(&mut store, &project);
    attach(&mut store, &project.id, &child, "chart.md");
    let manifest = read_manifest(&store.0, &project.id).unwrap();
    let file = format!("attachments/{}.txt", manifest.attachments[0].sha256);
    let original = serde_json::to_value(&manifest).unwrap();
    let path = directory.path().join("fixture.arbor");
    repack(&path, &original, &file, b"# Tide charts");
    assert!(StagedBundle::open(&path).is_ok());

    let mut bad = original.clone();
    bad["version"] = json!(2);
    repack(&path, &bad, &file, b"# Tide charts");
    assert_eq!(
        StagedBundle::open(&path).err(),
        Some(BundleError::UnsupportedVersion)
    );

    let mut bad = original.clone();
    bad["project"]["centerNodeId"] = json!(Uuid::new_v4().to_string());
    repack(&path, &bad, &file, b"# Tide charts");
    assert_eq!(
        StagedBundle::open(&path).err(),
        Some(BundleError::InvalidBundle)
    );

    let mut bad = original.clone();
    bad["edges"].as_array_mut().unwrap().push(json!({
        "id": Uuid::new_v4().to_string(), "fromNodeId": project.root.id, "toNodeId": child,
        "edgeType": "prerequisite", "createdAt": project.created_at
    }));
    repack(&path, &bad, &file, b"# Tide charts");
    assert_eq!(
        StagedBundle::open(&path).err(),
        Some(BundleError::InvalidBundle)
    );

    repack(&path, &original, &file, b"Corrupt payload");
    assert_eq!(
        StagedBundle::open(&path).err(),
        Some(BundleError::InvalidBundle)
    );
    assert_eq!(store.list().unwrap().len(), 1);
}
