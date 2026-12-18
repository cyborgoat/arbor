use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    thread::{self, JoinHandle},
};

use super::*;
use crate::ai::{bearer_header, test_config};

const OK: &str = r#"{"choices":[{"message":{"content":"OK"}}]}"#;
const STREAM: &str = concat!(
    ": keep-alive\r\n\r\n",
    "data: {\"choices\":[\r\n",
    "data: {\"delta\":{\"content\":\"O✓\"}}]}\r\n\r\n",
    "data: [DONE]\r\n\r\n",
);

enum Reply {
    Json(u16, &'static str),
    Stream { body: &'static str, stall: bool },
    Redirect(String),
    Stall,
}

struct Request {
    path: String,
    authorization: Option<String>,
    body: Value,
}

fn mock_provider(replies: Vec<Reply>) -> (ProviderConfig, JoinHandle<Vec<Request>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let task = thread::spawn(move || {
        replies
            .into_iter()
            .map(|reply| {
                let (stream, _) = listener.accept().unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(4))).unwrap();
                let mut reader = BufReader::new(stream);
                let mut path = String::new();
                reader.read_line(&mut path).unwrap();
                let mut length = 0;
                let mut authorization = None;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap() == 0 || line == "\r\n" {
                        break;
                    }
                    if let Some((name, value)) = line.split_once(':') {
                        if name.eq_ignore_ascii_case("content-length") {
                            length = value.trim().parse().unwrap();
                        }
                        if name.eq_ignore_ascii_case("authorization") {
                            authorization = Some(value.trim().to_owned());
                        }
                    }
                }
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                let stream = reader.get_mut();
                let stalls = matches!(&reply, Reply::Stall | Reply::Stream { stall: true, .. });
                match reply {
                    Reply::Json(status, payload) => write!(
                        stream,
                        "HTTP/1.1 {status} Fixture\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
                        payload.len()
                    ).unwrap(),
                    Reply::Stream { body, stall } => {
                        let length = body.len() + usize::from(stall);
                        write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n").unwrap();
                        if stall {
                            stream.write_all(body.as_bytes()).unwrap();
                        } else {
                            for bytes in body.as_bytes().chunks(3) {
                                stream.write_all(bytes).unwrap_or_else(|error| {
                                    panic!("fixture write failed: {error}")
                                });
                            }
                        }
                    }
                    Reply::Redirect(url) => write!(
                        stream,
                        "HTTP/1.1 307 Temporary Redirect\r\nLocation: {url}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                    ).unwrap(),
                    Reply::Stall => (),
                }
                if stalls {
                    // The client should drop this unfinished HTTP request after timeout or cancel.
                    let mut byte = [0];
                    assert_eq!(reader.read(&mut byte).unwrap(), 0);
                }
                Request { path, authorization, body: serde_json::from_slice(&body).unwrap() }
            })
            .collect()
    });
    (test_config(&format!("http://127.0.0.1:{port}/v1")), task)
}

async fn run(config: &ProviderConfig) -> Result<ConnectionMode, ProviderError> {
    ProviderGateway::new()
        .unwrap()
        .test_connection(config, None, &CancellationToken::new(), |_| Ok(()))
        .await
}

#[tokio::test]
async fn streaming_and_configured_capabilities() {
    let (mut config, mock) = mock_provider(vec![
        Reply::Stream {
            body: STREAM,
            stall: false,
        },
        Reply::Json(
            200,
            r#"{"choices":[{"message":{"content":"{\"ok\":true}"}}]}"#,
        ),
        Reply::Json(
            200,
            r#"{"choices":[{"message":{"tool_calls":[{"function":{"name":"connection_test","arguments":"{}"}}]}}]}"#,
        ),
    ]);
    config.structured_output = true;
    config.tool_calling = true;
    assert_eq!(run(&config).await, Ok(ConnectionMode::Streaming));
    let requests = mock.join().unwrap();
    assert_eq!(
        requests[0].path.trim_end(),
        "POST /v1/chat/completions HTTP/1.1"
    );
    assert_eq!(requests[0].body["messages"][0]["content"], "Reply with OK.");
    assert_eq!(requests[0].body["stream"], true);
    assert_eq!(requests[1].body["response_format"]["type"], "json_schema");
    assert_eq!(
        requests[2].body["tool_choice"]["function"]["name"],
        "connection_test"
    );
}

#[tokio::test]
async fn falls_back_when_streaming_is_unsupported() {
    let (config, mock) = mock_provider(vec![
        Reply::Json(
            400,
            r#"{"error":{"param":"stream","message":"streaming unsupported"}}"#,
        ),
        Reply::Json(
            400,
            r#"{"error":{"param":"max_completion_tokens","message":"unknown parameter"}}"#,
        ),
        Reply::Json(200, OK),
    ]);
    assert_eq!(run(&config).await, Ok(ConnectionMode::Fallback));
    let requests = mock.join().unwrap();
    assert_eq!(requests[0].body["stream"], true);
    assert_eq!(requests[1].body["stream"], false);
    assert_eq!(requests[2].body["max_tokens"], 512);
    assert!(requests[2].body.get("max_completion_tokens").is_none());
}

#[tokio::test]
async fn rejects_malformed_and_unsupported_outputs() {
    let (config, mock) = mock_provider(vec![Reply::Json(200, r#"{"choices":[]}"#)]);
    assert_eq!(run(&config).await, Err(ProviderError::MalformedResponse));
    mock.join().unwrap();

    let (mut config, mock) = mock_provider(vec![
        Reply::Json(200, OK),
        Reply::Json(
            400,
            r#"{"error":{"param":"response_format","message":"unsupported fixture-key"}}"#,
        ),
    ]);
    config.structured_output = true;
    let error = run(&config).await.unwrap_err();
    assert_eq!(
        serde_json::to_string(&error).unwrap(),
        "\"unsupportedCapability\""
    );
    mock.join().unwrap();

    let (mut config, mock) = mock_provider(vec![
        Reply::Json(200, OK),
        Reply::Json(
            200,
            r#"{"choices":[{"message":{"content":"{\"ok\":\"true\"}"}}]}"#,
        ),
    ]);
    config.structured_output = true;
    assert_eq!(run(&config).await, Err(ProviderError::MalformedResponse));
    mock.join().unwrap();
}

#[tokio::test]
async fn timeout_and_midstream_cancellation_close_the_request() {
    let (mut config, mock) = mock_provider(vec![Reply::Stall]);
    config.timeout_seconds = 1;
    assert_eq!(run(&config).await, Err(ProviderError::Timeout));
    tokio::task::spawn_blocking(|| mock.join().unwrap())
        .await
        .unwrap();

    let (config, mock) = mock_provider(vec![Reply::Stream {
        body: "data: {\"choices\":[{\"delta\":{\"content\":\"OK\"}}]}\n\n",
        stall: true,
    }]);
    let cancel = CancellationToken::new();
    let result = ProviderGateway::new()
        .unwrap()
        .test_connection(&config, None, &cancel, |event| {
            if matches!(event, ConnectionEvent::Receiving) {
                cancel.cancel();
            }
            Ok(())
        })
        .await;
    assert_eq!(result, Err(ProviderError::Cancelled));
    tokio::task::spawn_blocking(|| mock.join().unwrap())
        .await
        .unwrap();
}

#[tokio::test]
async fn accepts_full_http_endpoint_with_api_key() {
    let (mut config, mock) = mock_provider(vec![Reply::Json(200, OK)]);
    config.base_url.push_str("/chat/completions/");
    config.streaming = false;
    let config = config.validate().unwrap();
    let authorization = bearer_header("fixture-key").unwrap();
    let result = ProviderGateway::new()
        .unwrap()
        .test_connection(
            &config,
            Some(&authorization),
            &CancellationToken::new(),
            |_| Ok(()),
        )
        .await;
    assert_eq!(result, Ok(ConnectionMode::NonStreaming));
    let requests = mock.join().unwrap();
    assert_eq!(
        requests[0].path.trim_end(),
        "POST /v1/chat/completions HTTP/1.1"
    );
    assert_eq!(
        requests[0].authorization.as_deref(),
        Some("Bearer fixture-key")
    );
}

#[tokio::test]
async fn authorization_is_never_forwarded_on_redirect() {
    let destination = TcpListener::bind("127.0.0.1:0").unwrap();
    let target = format!(
        "http://{}/v1/chat/completions",
        destination.local_addr().unwrap()
    );
    let (config, mock) = mock_provider(vec![Reply::Redirect(target)]);
    let authorization = bearer_header("fixture-key").unwrap();
    let result = ProviderGateway::new()
        .unwrap()
        .test_connection(
            &config,
            Some(&authorization),
            &CancellationToken::new(),
            |_| Ok(()),
        )
        .await;
    assert_eq!(result, Err(ProviderError::Redirect));
    assert!(mock.join().unwrap()[0].authorization.as_deref() == Some("Bearer fixture-key"));
    destination.set_nonblocking(true).unwrap();
    assert_eq!(
        destination.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
}

#[tokio::test]
async fn graph_generation_repairs_malformed_json_and_validates_the_model_contract() {
    use crate::proposals::{ModelProposal, ProposalContext, model_schema};
    use uuid::Uuid;

    const VALID: &str = r#"{"choices":[{"message":{"content":"{\"suggestions\":[{\"question\":\"What is a vector?\",\"rationale\":\"Prerequisite\"},{\"question\":\"What is a dot product?\",\"rationale\":\"Prerequisite\"}]}"}}]}"#;
    let (mut config, mock) = mock_provider(vec![Reply::Json(200, OK), Reply::Json(200, VALID)]);
    config.structured_output = true;
    let context = ProposalContext {
        for_setup: false,
        project_id: Uuid::new_v4(),
        target_node_id: Uuid::new_v4(),
        revision: 0,
        is_root: false,
        question: "How is attention scored?".into(),
        goal: Some("Explain Transformers".into()),
    };
    let (instructions, data) = context.prompts(None);
    let result: ModelProposal = ProviderGateway::new()
        .unwrap()
        .generate_json(
            &config,
            None,
            (&instructions, &data),
            model_schema(),
            &CancellationToken::new(),
            |value| context.validate(value),
        )
        .await
        .unwrap();
    assert_eq!(result.suggestions.len(), 2);
    let requests = mock.join().unwrap();
    assert_eq!(
        requests[0].body["response_format"]["json_schema"]["name"],
        "prerequisite_questions"
    );
    assert_eq!(requests[0].body["messages"][1]["content"], data);
    assert!(
        requests[1].body["messages"][0]["content"]
            .as_str()
            .unwrap()
            .contains("Return only valid JSON")
    );
}

#[tokio::test]
async fn answer_assessment_retries_unsupported_evidence() {
    use crate::learning::{AssessmentContext, AssessmentFeedback, assessment_schema};

    let (config, mock) = mock_provider(vec![
        Reply::Json(
            200,
            r#"{"choices":[{"message":{"content":"{\"proposedLevel\":2,\"rubric\":{\"correctness\":3,\"completeness\":2,\"reasoning\":2,\"application\":0,\"misconceptions\":3},\"evidence\":\"Invented quote\",\"feedback\":\"Explain the effect of the Sun.\"}"}}]}"#,
        ),
        Reply::Json(
            200,
            r#"{"choices":[{"message":{"content":"{\"proposedLevel\":2,\"rubric\":{\"correctness\":3,\"completeness\":2,\"reasoning\":2,\"application\":0,\"misconceptions\":3},\"evidence\":\"The Moon's gravity\",\"feedback\":\"Explain the effect of the Sun.\"}"}}]}"#,
        ),
    ]);
    let context = AssessmentContext {
        node_id: "local-node-id".into(),
        revision: 8,
        question: "What causes tides?".into(),
        answer: "The Moon's gravity causes tides.".into(),
    };
    let (instructions, data) = context.prompts(None);
    let feedback: AssessmentFeedback = ProviderGateway::new()
        .unwrap()
        .generate_json(
            &config,
            None,
            (&instructions, &data),
            assessment_schema(),
            &CancellationToken::new(),
            |feedback| context.validate(feedback),
        )
        .await
        .unwrap();
    assert_eq!(feedback.proposed_level, 2);
    assert_eq!(feedback.evidence, "The Moon's gravity");
    let requests = mock.join().unwrap();
    assert_eq!(requests.len(), 2);
    for request in requests {
        let data: Value =
            serde_json::from_str(request.body["messages"][1]["content"].as_str().unwrap()).unwrap();
        assert_eq!(
            data,
            json!({ "question": context.question, "answer": context.answer })
        );
        assert_eq!(request.authorization, None);
    }
}
