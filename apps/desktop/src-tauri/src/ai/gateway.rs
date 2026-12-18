use std::time::Duration;

use reqwest::{
    Client, Response, StatusCode,
    header::{AUTHORIZATION, CONTENT_TYPE, HeaderValue},
};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use tokio::time::{Instant, timeout_at};
use tokio_util::sync::CancellationToken;

use super::{ConnectionEvent, ConnectionMode, ProviderConfig, ProviderError};

/// Large enough for structured replies near the 128K output ceiling.
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;
const MIN_FIRST_OUTPUT: Duration = Duration::from_secs(60);
const GENERATION_LIMIT: Duration = Duration::from_secs(600);

pub(crate) struct ProviderGateway(Client);

impl ProviderGateway {
    pub fn new() -> Result<Self, ProviderError> {
        // reqwest's rustls-no-provider feature uses the installed crypto provider.
        let _ = rustls::crypto::ring::default_provider().install_default();
        Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .no_proxy()
            .build()
            .map(Self)
            .map_err(transport_error)
    }

    pub async fn test_connection(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
        cancel: &CancellationToken,
        mut report: impl FnMut(ConnectionEvent) -> Result<(), ProviderError>,
    ) -> Result<ConnectionMode, ProviderError> {
        let mut receiving = false;
        let operation = async {
            let mode = self
                .stream_chat(
                    config,
                    authorization,
                    probe_request(config, "Reply with OK."),
                    |text| {
                        if !receiving && !text.trim().is_empty() {
                            report(ConnectionEvent::Receiving)?;
                            receiving = true;
                        }
                        Ok(())
                    },
                )
                .await?;
            if config.structured_output {
                report(ConnectionEvent::CheckingStructuredOutput)?;
                self.probe_structured(config, authorization).await?;
            }
            if config.tool_calling {
                report(ConnectionEvent::CheckingToolCalling)?;
                self.probe_tools(config, authorization).await?;
            }
            Ok(mode)
        };

        with_deadline(
            Duration::from_secs(config.timeout_seconds.into()),
            cancel,
            operation,
        )
        .await
    }

    pub(crate) async fn generate_json<T: DeserializeOwned>(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
        (instructions, context): (&str, &str),
        schema: Value,
        cancel: &CancellationToken,
        validate: impl Fn(T) -> Result<T, ProviderError>,
    ) -> Result<T, ProviderError> {
        self.generate_json_with_preview(
            config,
            authorization,
            (instructions, context, schema),
            cancel,
            validate,
            None,
        )
        .await
    }

    pub(crate) async fn generate_json_with_preview<T: DeserializeOwned>(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
        (instructions, context, schema): (&str, &str, Value),
        cancel: &CancellationToken,
        validate: impl Fn(T) -> Result<T, ProviderError>,
        mut preview: Option<&mut (dyn FnMut(&str) + Send)>,
    ) -> Result<T, ProviderError> {
        let request_bytes = instructions.len() + context.len() + schema.to_string().len() + 256;
        let output_tokens = config.output_tokens;
        if config
            .context_tokens
            .is_some_and(|limit| request_bytes + output_tokens as usize > limit as usize)
        {
            return Err(ProviderError::InvalidLimits);
        }
        let operation = async {
            let mut use_schema = config.structured_output;
            let mut last_error = ProviderError::MalformedResponse;
            for attempt in 0..2 {
                let system = if attempt != 0 && last_error == ProviderError::MalformedResponse {
                    format!("{instructions} Return only valid JSON matching the requested shape.")
                } else {
                    instructions.to_owned()
                };
                let mut body = json!({
                    "model": config.model,
                    "messages": [
                        { "role": "system", "content": system },
                        { "role": "user", "content": context }
                    ],
                    "max_completion_tokens": output_tokens,
                    "stream": false
                });
                if let Some(temperature) = config.temperature {
                    body["temperature"] = json!(temperature);
                }
                if use_schema {
                    body["response_format"] =
                        json!({ "type": "json_schema", "json_schema": schema });
                }
                // Stream all generation types when enabled, even if only guides show a preview.
                let mut text = String::new();
                let result = self
                    .stream_chat(config, authorization, body, |delta| {
                        if !delta.is_empty() {
                            text.push_str(delta);
                            if let Some(report) = preview.as_mut() {
                                report(&text);
                            }
                        }
                        Ok(())
                    })
                    .await
                    .and_then(|_| {
                        serde_json::from_str(&text).map_err(|_| ProviderError::MalformedResponse)
                    });
                match result.and_then(&validate) {
                    Err(ProviderError::UnsupportedCapability) if use_schema => {
                        use_schema = false;
                        last_error = ProviderError::UnsupportedCapability;
                    }
                    Err(ProviderError::MalformedResponse) => {
                        if let Some(report) = preview.as_mut() {
                            report("");
                        }
                        last_error = ProviderError::MalformedResponse;
                    }
                    result => return result,
                }
            }
            Err(last_error)
        };
        with_deadline(GENERATION_LIMIT, cancel, operation).await
    }

    async fn stream_chat(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
        mut body: Value,
        mut on_text: impl FnMut(&str) -> Result<(), ProviderError>,
    ) -> Result<ConnectionMode, ProviderError> {
        let idle = Duration::from_secs(config.timeout_seconds.into());
        let first_output = Instant::now() + idle.max(MIN_FIRST_OUTPUT);
        body["stream"] = json!(config.streaming);
        let request = async {
            match self.send(config, authorization, &mut body).await {
                Err(ProviderError::UnsupportedCapability) if config.streaming => {
                    body["stream"] = json!(false);
                    self.send(config, authorization, &mut body).await
                }
                result => result,
            }
        };
        // Headers and capability negotiation share the first-output budget.
        let response = timeout_at(first_output, request)
            .await
            .map_err(|_| ProviderError::Timeout)??;
        if is_event_stream(&response) {
            read_stream(response, first_output, idle, on_text).await?;
            return Ok(ConnectionMode::Streaming);
        }
        let body = read_chat_body(response, first_output, idle).await?;
        on_text(&parse_message(&body)?.require_text()?)?;
        Ok(if config.streaming {
            ConnectionMode::Fallback
        } else {
            ConnectionMode::NonStreaming
        })
    }

    async fn probe_structured(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
    ) -> Result<(), ProviderError> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct ProbeReply {
            ok: bool,
        }

        let result: ProbeReply = self
            .generate_structured(
                config,
                authorization,
                probe_request(config, "Return a JSON object with ok set to true."),
                json!({
                    "name": "connection_test",
                    "strict": true,
                    "schema": {
                        "type": "object",
                        "properties": { "ok": { "type": "boolean" } },
                        "required": ["ok"],
                        "additionalProperties": false
                    }
                }),
            )
            .await?;
        if !result.ok {
            return Err(ProviderError::MalformedResponse);
        }
        Ok(())
    }

    async fn generate_structured<T: DeserializeOwned>(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
        mut body: Value,
        schema: Value,
    ) -> Result<T, ProviderError> {
        body["response_format"] = json!({ "type": "json_schema", "json_schema": schema });
        read_json_message(self.send(config, authorization, &mut body).await?).await
    }

    async fn probe_tools(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
    ) -> Result<(), ProviderError> {
        let mut body = probe_request(config, "Call the connection_test tool with no arguments.");
        body["tools"] = json!([{
            "type": "function",
            "function": {
                "name": "connection_test",
                "description": "A test tool that takes no arguments.",
                "parameters": { "type": "object", "properties": {}, "additionalProperties": false }
            }
        }]);
        body["tool_choice"] = json!({
            "type": "function", "function": { "name": "connection_test" }
        });
        let message = read_message(self.send(config, authorization, &mut body).await?).await?;
        let [call] = message.tool_calls.as_slice() else {
            return Err(ProviderError::UnsupportedCapability);
        };
        let args: Value = serde_json::from_str(&call.function.arguments)
            .map_err(|_| ProviderError::MalformedResponse)?;
        if call.function.name != "connection_test" || args != json!({}) {
            return Err(ProviderError::MalformedResponse);
        }
        Ok(())
    }

    async fn send(
        &self,
        config: &ProviderConfig,
        authorization: Option<&HeaderValue>,
        body: &mut Value,
    ) -> Result<Response, ProviderError> {
        let url = config.chat_url()?;
        loop {
            let mut request = self.0.post(url.clone()).json(body);
            if let Some(authorization) = authorization {
                request = request.header(AUTHORIZATION, authorization.clone());
            }
            let response = request.send().await.map_err(transport_error)?;
            match response.status() {
                status if status.is_success() => return Ok(response),
                status if status.is_redirection() => return Err(ProviderError::Redirect),
                StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                    return Err(ProviderError::Authentication);
                }
                StatusCode::TOO_MANY_REQUESTS => return Err(ProviderError::RateLimited),
                StatusCode::NOT_IMPLEMENTED if has_optional_capability(body) => {
                    return Err(ProviderError::UnsupportedCapability);
                }
                StatusCode::BAD_REQUEST | StatusCode::UNPROCESSABLE_ENTITY => {
                    let bytes = read_body(response).await?;
                    let error = serde_json::from_slice::<ErrorEnvelope>(&bytes)
                        .map(|envelope| envelope.error);
                    if let Ok(error) = error {
                        if error.rejects("max_completion_tokens")
                            && let Some(limit) = body
                                .as_object_mut()
                                .and_then(|object| object.remove("max_completion_tokens"))
                        {
                            body["max_tokens"] = limit;
                            continue;
                        }
                        if (body["stream"] == true && error.rejects("stream"))
                            || (body.get("response_format").is_some()
                                && error.rejects("response_format"))
                            || (body.get("tools").is_some()
                                && (error.rejects("tools") || error.rejects("tool_choice")))
                        {
                            return Err(ProviderError::UnsupportedCapability);
                        }
                    }
                    return Err(ProviderError::RequestRejected);
                }
                _ => return Err(ProviderError::RequestRejected),
            }
        }
    }
}

async fn with_deadline<T>(
    limit: Duration,
    cancel: &CancellationToken,
    operation: impl Future<Output = Result<T, ProviderError>>,
) -> Result<T, ProviderError> {
    tokio::select! {
        biased;
        _ = cancel.cancelled() => Err(ProviderError::Cancelled),
        result = tokio::time::timeout(limit, operation) => {
            result.map_err(|_| ProviderError::Timeout)?
        }
    }
}

fn probe_request(config: &ProviderConfig, prompt: &str) -> Value {
    let mut body = json!({
        "model": config.model,
        "messages": [{ "role": "user", "content": prompt }],
        "max_completion_tokens": config.output_tokens.min(512),
        "stream": false,
    });
    if let Some(temperature) = config.temperature {
        body["temperature"] = json!(temperature);
    }
    body
}

fn has_optional_capability(body: &Value) -> bool {
    body["stream"] == true || body.get("response_format").is_some() || body.get("tools").is_some()
}

#[derive(Deserialize)]
struct ErrorEnvelope {
    error: ApiError,
}

#[derive(Deserialize)]
struct ApiError {
    param: Option<String>,
    #[serde(default)]
    message: String,
}

impl ApiError {
    fn rejects(&self, parameter: &str) -> bool {
        if self.param.as_deref() == Some(parameter) {
            return true;
        }
        let message = self.message.to_ascii_lowercase();
        message.contains(parameter)
            && ["unsupported", "not supported", "unknown", "unrecognized"]
                .iter()
                .any(|term| message.contains(term))
    }
}

#[derive(Deserialize)]
struct ChatEnvelope<T> {
    choices: Vec<T>,
}

#[derive(Deserialize)]
struct MessageChoice {
    message: Message,
}

#[derive(Deserialize)]
struct Message {
    content: Option<String>,
    #[serde(default)]
    tool_calls: Vec<ToolCall>,
}

impl Message {
    fn require_text(self) -> Result<String, ProviderError> {
        self.content
            .filter(|text| !text.trim().is_empty())
            .ok_or(ProviderError::MalformedResponse)
    }
}

#[derive(Deserialize)]
struct ToolCall {
    function: ToolFunction,
}

#[derive(Deserialize)]
struct ToolFunction {
    name: String,
    arguments: String,
}

async fn read_message(response: Response) -> Result<Message, ProviderError> {
    parse_message(&read_body(response).await?)
}

fn parse_message(body: &[u8]) -> Result<Message, ProviderError> {
    let parsed: ChatEnvelope<MessageChoice> =
        serde_json::from_slice(body).map_err(|_| ProviderError::MalformedResponse)?;
    parsed
        .choices
        .into_iter()
        .next()
        .map(|choice| choice.message)
        .ok_or(ProviderError::MalformedResponse)
}

async fn read_json_message<T: DeserializeOwned>(response: Response) -> Result<T, ProviderError> {
    let text = read_message(response).await?.require_text()?;
    serde_json::from_str(&text).map_err(|_| ProviderError::MalformedResponse)
}

async fn read_body(response: Response) -> Result<Vec<u8>, ProviderError> {
    read_chat_body(
        response,
        Instant::now() + GENERATION_LIMIT,
        GENERATION_LIMIT,
    )
    .await
}

async fn read_chat_body(
    mut response: Response,
    mut deadline: Instant,
    idle: Duration,
) -> Result<Vec<u8>, ProviderError> {
    let mut body = Vec::new();
    while let Some(chunk) = timeout_at(deadline, response.chunk())
        .await
        .map_err(|_| ProviderError::Timeout)?
        .map_err(transport_error)?
    {
        if chunk.iter().any(|byte| !byte.is_ascii_whitespace()) {
            deadline = Instant::now() + idle;
        }
        if body.len() + chunk.len() > MAX_BODY_BYTES {
            return Err(ProviderError::ResponseTooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn is_event_stream(response: &Response) -> bool {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| {
            value.split(';').next().is_some_and(|media_type| {
                media_type.trim().eq_ignore_ascii_case("text/event-stream")
            })
        })
}

#[derive(Deserialize)]
struct StreamChoice {
    delta: Delta,
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct Delta {
    content: Option<String>,
    // Count model activity without including private reasoning in the guide or preview.
    reasoning_content: Option<Value>,
}

#[derive(Default)]
struct EventStream {
    line: Vec<u8>,
    data: Vec<u8>,
    after_cr: bool,
    saw_text: bool,
    progressed: bool,
}

impl EventStream {
    fn push(
        &mut self,
        chunk: &[u8],
        on_text: &mut impl FnMut(&str) -> Result<(), ProviderError>,
    ) -> Result<bool, ProviderError> {
        for &byte in chunk {
            let after_cr = std::mem::replace(&mut self.after_cr, byte == b'\r');
            match byte {
                b'\n' if after_cr => (),
                b'\n' | b'\r' => {
                    if self.line.is_empty() && !self.data.is_empty() {
                        if self.dispatch(on_text)? {
                            return Ok(true);
                        }
                    } else if let Some(field) = self.line.strip_prefix(b"data") {
                        if let Some(value) = field.strip_prefix(b":") {
                            let value = value.strip_prefix(b" ").unwrap_or(value);
                            self.data.extend_from_slice(value);
                            self.data.push(b'\n');
                        } else if field.is_empty() {
                            self.data.push(b'\n');
                        }
                    }
                    self.line.clear();
                }
                _ => self.line.push(byte),
            }
        }
        Ok(false)
    }

    fn dispatch(
        &mut self,
        on_text: &mut impl FnMut(&str) -> Result<(), ProviderError>,
    ) -> Result<bool, ProviderError> {
        let data = std::mem::take(&mut self.data);
        let data = std::str::from_utf8(&data).map_err(|_| ProviderError::MalformedResponse)?;
        if data.trim() == "[DONE]" {
            return Ok(true);
        }
        if !data.trim().is_empty() {
            let event: ChatEnvelope<StreamChoice> =
                serde_json::from_str(data).map_err(|_| ProviderError::MalformedResponse)?;
            if let Some(choice) = event.choices.into_iter().next() {
                self.progressed |= choice
                    .delta
                    .reasoning_content
                    .as_ref()
                    .and_then(Value::as_str)
                    .is_some_and(|text| !text.is_empty());
                if let Some(text) = choice.delta.content {
                    self.progressed |= !text.is_empty();
                    self.saw_text |= !text.trim().is_empty();
                    on_text(&text)?;
                }
                // Some providers finish the choice but keep the SSE connection open.
                return Ok(choice.finish_reason.is_some());
            }
        }
        Ok(false)
    }
}

async fn read_stream(
    mut response: Response,
    mut deadline: Instant,
    idle: Duration,
    mut on_text: impl FnMut(&str) -> Result<(), ProviderError>,
) -> Result<(), ProviderError> {
    let mut stream = EventStream::default();
    let mut bytes = 0;
    let mut done = false;
    while let Some(chunk) = timeout_at(deadline, response.chunk())
        .await
        .map_err(|_| ProviderError::Timeout)?
        .map_err(transport_error)?
    {
        bytes += chunk.len();
        if bytes > MAX_BODY_BYTES {
            return Err(ProviderError::ResponseTooLarge);
        }
        if stream.push(&chunk, &mut on_text)? {
            done = true;
            break;
        }
        // SSE comments, empty deltas and keep-alives cannot extend a stalled generation.
        if std::mem::take(&mut stream.progressed) {
            deadline = Instant::now() + idle;
        }
    }
    if stream.saw_text && done {
        Ok(())
    } else {
        Err(ProviderError::MalformedResponse)
    }
}

fn transport_error(error: reqwest::Error) -> ProviderError {
    if error.is_timeout() {
        ProviderError::Timeout
    } else {
        ProviderError::Unreachable
    }
}

#[cfg(test)]
mod tests;
