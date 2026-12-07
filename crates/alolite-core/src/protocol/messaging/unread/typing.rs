use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::protocol::registry::ws;
use crate::protocol::wire::{
    parse_control_data, strip_group_prefix, unwrap_data, val_bool, wire_identity, WireData,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IncomingTypingEvent {
    pub thread_id: String,
    pub sender_id: String,
    pub is_group: bool,
    pub is_typing: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct TypingPayloadWireData {
    #[serde(
        alias = "uid",
        alias = "uidFrom",
        alias = "senderId",
        alias = "sender_id",
        alias = "userId",
        alias = "fromUid",
        alias = "idFrom"
    )]
    uid: Option<Value>,
    #[serde(alias = "gid", alias = "groupId", alias = "grid", alias = "group_id")]
    gid: Option<Value>,
    #[serde(alias = "isTyping", alias = "is_typing")]
    is_typing: Option<Value>,
}

impl TypingPayloadWireData {
    fn sender_id(&self) -> Option<String> {
        wire_identity(self.uid.as_ref())
    }

    fn group_id(&self) -> Option<String> {
        wire_identity(self.gid.as_ref())
    }

    fn explicit_typing(&self) -> Option<bool> {
        val_bool(self.is_typing.as_ref())
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct TypingItemWireData {
    #[serde(alias = "act", alias = "action", alias = "type", alias = "act_type")]
    act: Option<String>,
    data: Option<Value>,
    #[serde(flatten)]
    fields: TypingPayloadWireData,
}

fn is_live_typing_cmd(cmd: u16) -> bool {
    matches!(
        cmd,
        ws::PUSH_STATUS_1_1 | ws::PUSH_STATUS_GROUP | ws::CTRL_PUSH_CTRL
    )
}

fn parse_single_typing_item(cmd: u16, item: &Value, self_uin: &str) -> Option<IncomingTypingEvent> {
    let wire = TypingItemWireData::from_value(item);
    let act_lower = wire
        .act
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();

    let nested_val = parse_control_data(wire.data.as_ref());
    let nested = if nested_val.is_object() {
        TypingPayloadWireData::from_value(&nested_val)
    } else {
        TypingPayloadWireData::default()
    };

    let explicit_typing = nested
        .explicit_typing()
        .or_else(|| wire.fields.explicit_typing());

    let is_typing_act = matches!(act_lower.as_str(), "typing" | "typing_group" | "is_typing");
    let implicit_push_typing = matches!(cmd, ws::PUSH_STATUS_1_1 | ws::PUSH_STATUS_GROUP)
        && act_lower.is_empty()
        && explicit_typing.is_some();
    if !is_typing_act && !implicit_push_typing {
        return None;
    }

    let sender_id = nested.sender_id().or_else(|| wire.fields.sender_id())?;
    if !self_uin.is_empty() && sender_id == self_uin {
        return None;
    }

    let gid = nested.group_id().or_else(|| wire.fields.group_id());
    let (thread_id, is_group) = if let Some(gid) = gid {
        (format!("g{}", strip_group_prefix(&gid)), true)
    } else if cmd == ws::PUSH_STATUS_GROUP || act_lower == "typing_group" {
        return None;
    } else {
        (sender_id.clone(), false)
    };

    Some(IncomingTypingEvent {
        thread_id,
        sender_id,
        is_group,
        is_typing: explicit_typing.unwrap_or(true),
    })
}

fn collect_actions(cmd: u16, node: &Value, self_uin: &str, out: &mut Vec<IncomingTypingEvent>) {
    if let Some(actions) = node.get("actions").and_then(Value::as_array) {
        for item in actions {
            if let Some(ev) = parse_single_typing_item(cmd, item, self_uin) {
                out.push(ev);
            }
        }
    }
}

pub fn parse_typing_events(
    cmd: u16,
    data_node: &Value,
    self_uin: &str,
) -> Vec<IncomingTypingEvent> {
    if !is_live_typing_cmd(cmd) {
        return Vec::new();
    }

    let has_direct_action = ["act", "action", "type", "act_type"]
        .iter()
        .any(|key| data_node.get(*key).is_some());
    let root = if has_direct_action {
        data_node
    } else {
        unwrap_data(data_node)
    };
    let mut out = Vec::new();
    collect_actions(cmd, root, self_uin, &mut out);

    for item in crate::protocol::wire::iter_control_items(root) {
        if item.get("actions").and_then(Value::as_array).is_some() {
            if !std::ptr::eq(item, root) {
                collect_actions(cmd, item, self_uin, &mut out);
            }
        } else if let Some(ev) = parse_single_typing_item(cmd, item, self_uin) {
            out.push(ev);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_one_to_one_typing_when_push_status_1_1_has_action() {
        let payload = json!({
            "actions": [
                { "act": "typing", "data": { "uid": "2001", "isTyping": true } },
                { "act": "seen", "data": { "uid": "2002" } }
            ]
        });
        assert_eq!(
            parse_typing_events(ws::PUSH_STATUS_1_1, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "2001".into(),
                sender_id: "2001".into(),
                is_group: false,
                is_typing: true,
            }]
        );
    }

    #[test]
    fn ignores_typing_when_sender_is_self_or_zero() {
        let payload = json!({
            "actions": [
                { "act": "typing", "data": { "uid": "9999" } },
                { "act": "typing", "data": { "uid": "0" } },
                { "act": "typing", "data": { "uid": "   " } }
            ]
        });
        assert!(parse_typing_events(ws::PUSH_STATUS_1_1, &payload, "9999").is_empty());
    }

    #[test]
    fn parses_group_typing_when_data_is_stringified_json() {
        let payload = json!({
            "actions": [
                { "act": "typing", "data": "{\"uid\":\"3001\",\"gid\":\"88888\"}" }
            ]
        });
        assert_eq!(
            parse_typing_events(ws::PUSH_STATUS_GROUP, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "g88888".into(),
                sender_id: "3001".into(),
                is_group: true,
                is_typing: true,
            }]
        );
    }

    #[test]
    fn ignores_group_typing_when_gid_is_missing() {
        let push_group_payload = json!({
            "actions": [
                { "act": "typing", "data": { "uid": "3001" } },
                { "act": "typing_group", "data": { "uid": "3002" } }
            ]
        });
        assert!(parse_typing_events(ws::PUSH_STATUS_GROUP, &push_group_payload, "9999").is_empty());

        let ctrl_group_payload = json!({
            "actions": [{ "act": "typing_group", "data": { "uid": "3002" } }]
        });
        assert!(parse_typing_events(ws::CTRL_PUSH_CTRL, &ctrl_group_payload, "9999").is_empty());
    }

    #[test]
    fn parses_is_typing_false_when_explicitly_set() {
        let payload = json!({
            "actions": [
                { "act": "typing", "data": { "uid": "2001", "isTyping": false } }
            ]
        });
        assert_eq!(
            parse_typing_events(ws::PUSH_STATUS_1_1, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "2001".into(),
                sender_id: "2001".into(),
                is_group: false,
                is_typing: false,
            }]
        );
    }

    #[test]
    fn parses_push_status_when_act_is_empty_and_is_typing_is_present() {
        let payload = json!({
            "uid": "2005",
            "is_typing": true
        });
        assert_eq!(
            parse_typing_events(ws::PUSH_STATUS_1_1, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "2005".into(),
                sender_id: "2005".into(),
                is_group: false,
                is_typing: true,
            }]
        );
    }

    #[test]
    fn parses_ctrl_push_typing_when_act_type_is_used() {
        let payload = json!({
            "controls": [
                {
                    "content": {
                        "act_type": "typing",
                        "data": "{\"uid\":\"4001\",\"gid\":\"777\"}"
                    }
                }
            ]
        });
        assert_eq!(
            parse_typing_events(ws::CTRL_PUSH_CTRL, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "g777".into(),
                sender_id: "4001".into(),
                is_group: true,
                is_typing: true,
            }]
        );
    }

    #[test]
    fn ignores_typing_when_command_is_offline_pull_or_non_typing() {
        let payload = json!({
            "actions": [{ "act": "typing", "data": { "uid": "2001" } }]
        });
        assert!(parse_typing_events(ws::CTRL_PULL_CTRL, &payload, "9999").is_empty());
        assert!(parse_typing_events(ws::CTRL_ACTION, &payload, "9999").is_empty());
        assert!(parse_typing_events(ws::PUSH_MSG_1_1, &payload, "9999").is_empty());
    }

    #[test]
    fn unwraps_nested_data_envelope_when_present() {
        let payload = json!({
            "data": {
                "data": {
                    "actions": [{ "act": "typing", "data": { "uid": "5001" } }]
                }
            }
        });
        assert_eq!(
            parse_typing_events(ws::PUSH_STATUS_1_1, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "5001".into(),
                sender_id: "5001".into(),
                is_group: false,
                is_typing: true,
            }]
        );
    }

    #[test]
    fn parses_flat_single_item_when_action_and_data_are_top_level() {
        let payload = json!({
            "act": "typing",
            "data": { "uid": "6001", "isTyping": true }
        });
        assert_eq!(
            parse_typing_events(ws::PUSH_STATUS_1_1, &payload, "9999"),
            vec![IncomingTypingEvent {
                thread_id: "6001".into(),
                sender_id: "6001".into(),
                is_group: false,
                is_typing: true,
            }]
        );
    }
}
