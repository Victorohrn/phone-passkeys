//! Drives the real binary over the native messaging protocol.

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::Value;

/// Sends the messages, closes stdin and returns every reply.
fn exchange(messages: &[&str]) -> Vec<Value> {
    let mut host = Command::new(env!("CARGO_BIN_EXE_phone-passkeys-host"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("the host starts");
    let mut stdin = host.stdin.take().unwrap();
    for message in messages {
        stdin.write_all(&(message.len() as u32).to_ne_bytes()).unwrap();
        stdin.write_all(message.as_bytes()).unwrap();
    }
    drop(stdin);

    let output = host.wait_with_output().unwrap();
    assert!(output.status.success());
    let mut rest = &output.stdout[..];
    let mut replies = Vec::new();
    while let Some((len, tail)) = rest.split_first_chunk() {
        let (body, tail) = tail.split_at(u32::from_ne_bytes(*len) as usize);
        replies.push(serde_json::from_slice(body).unwrap());
        rest = tail;
    }
    replies
}

/// A page can nest its options deeper than the JSON parser accepts. Without an
/// answer its request would wait until the extension's watchdog ends it.
#[test]
fn unparseable_message_gets_an_error_and_the_host_keeps_running() {
    let nested = format!(
        r#"{{"type":"start","id":"deep","cmd":"get","origin":"https://example.com","options":{}{}}}"#,
        "[".repeat(200),
        "]".repeat(200),
    );
    let replies = exchange(&[&nested, r#"{"type":"start","id":"next"}"#]);

    assert_eq!(replies.len(), 2, "one answer per message: {replies:?}");
    assert_eq!(replies[0]["type"], "error");
    assert_eq!(replies[0]["name"], "EncodingError");
    assert_eq!(replies[0]["id"], "");
    assert_eq!(replies[1]["id"], "next");
}
