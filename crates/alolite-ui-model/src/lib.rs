//! Renderer-agnostic UI state and reducer scaffold for future GPUI frontend.
//!
//! Intentionally depends on neither `gpui` nor `tauri` so view models and state
//! transitions can be developed and unit-tested before attaching a GPU renderer.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum AppSection {
    #[default]
    Chat,
    Contacts,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum ThemeMode {
    Light,
    Dark,
    #[default]
    System,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ThreadSummary {
    pub id: String,
    pub name: String,
    pub last_preview: String,
    pub unread_count: u32,
    pub is_group: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UiMessage {
    pub id: String,
    pub sender_name: String,
    pub text: String,
    pub is_outgoing: bool,
    pub ts: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum CallBarState {
    #[default]
    Idle,
    Incoming {
        call_id: u32,
        peer_name: String,
        is_video: bool,
    },
    Active {
        call_id: u32,
        peer_name: String,
        muted: bool,
        is_video: bool,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct UiState {
    pub logged_in: bool,
    pub is_online: bool,
    pub active_section: AppSection,
    pub theme: ThemeMode,
    pub threads: Vec<ThreadSummary>,
    pub selected_thread_id: Option<String>,
    pub messages_by_thread: HashMap<String, Vec<UiMessage>>,
    pub draft_by_thread: HashMap<String, String>,
    pub call_bar: CallBarState,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UiAction {
    SetLoggedIn(bool),
    SetOnline(bool),
    SetSection(AppSection),
    SetTheme(ThemeMode),
    UpsertThread(ThreadSummary),
    SelectThread(String),
    AppendMessage {
        thread_id: String,
        message: UiMessage,
    },
    SetDraft {
        thread_id: String,
        text: String,
    },
    ClearDraft {
        thread_id: String,
    },
    SetCallBar(CallBarState),
}

impl UiState {
    pub fn new() -> Self {
        Self {
            is_online: true,
            ..Self::default()
        }
    }

    /// Returns the currently selected thread summary, if any.
    pub fn active_thread(&self) -> Option<&ThreadSummary> {
        let id = self.selected_thread_id.as_deref()?;
        self.threads.iter().find(|t| t.id == id)
    }

    /// Returns messages for the currently selected thread.
    pub fn active_messages(&self) -> &[UiMessage] {
        let Some(id) = self.selected_thread_id.as_deref() else {
            return &[];
        };
        self.messages_by_thread
            .get(id)
            .map(Vec::as_slice)
            .unwrap_or(&[])
    }

    /// Applies a single state transition to the UI model.
    pub fn apply(&mut self, action: UiAction) {
        match action {
            UiAction::SetLoggedIn(v) => {
                self.logged_in = v;
                if !v {
                    self.threads.clear();
                    self.selected_thread_id = None;
                    self.messages_by_thread.clear();
                    self.draft_by_thread.clear();
                    self.call_bar = CallBarState::Idle;
                }
            }
            UiAction::SetOnline(v) => self.is_online = v,
            UiAction::SetSection(section) => self.active_section = section,
            UiAction::SetTheme(theme) => self.theme = theme,
            UiAction::UpsertThread(thread) => {
                if let Some(existing) = self.threads.iter_mut().find(|t| t.id == thread.id) {
                    *existing = thread;
                } else {
                    self.threads.push(thread);
                }
            }
            UiAction::SelectThread(thread_id) => {
                if let Some(thread) = self.threads.iter_mut().find(|t| t.id == thread_id) {
                    thread.unread_count = 0;
                }
                self.selected_thread_id = Some(thread_id);
                self.active_section = AppSection::Chat;
            }
            UiAction::AppendMessage { thread_id, message } => {
                let is_active = self.selected_thread_id.as_deref() == Some(thread_id.as_str());
                if let Some(thread) = self.threads.iter_mut().find(|t| t.id == thread_id) {
                    thread.last_preview = message.text.clone();
                    if !is_active && !message.is_outgoing {
                        thread.unread_count = thread.unread_count.saturating_add(1);
                    }
                }
                self.messages_by_thread
                    .entry(thread_id)
                    .or_default()
                    .push(message);
            }
            UiAction::SetDraft { thread_id, text } => {
                if text.trim().is_empty() {
                    self.draft_by_thread.remove(&thread_id);
                } else {
                    self.draft_by_thread.insert(thread_id, text);
                }
            }
            UiAction::ClearDraft { thread_id } => {
                self.draft_by_thread.remove(&thread_id);
            }
            UiAction::SetCallBar(call_bar) => self.call_bar = call_bar,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_thread(id: &str, name: &str) -> ThreadSummary {
        ThreadSummary {
            id: id.into(),
            name: name.into(),
            last_preview: String::new(),
            unread_count: 0,
            is_group: false,
        }
    }

    fn sample_msg(id: &str, text: &str, is_outgoing: bool) -> UiMessage {
        UiMessage {
            id: id.into(),
            sender_name: "Alice".into(),
            text: text.into(),
            is_outgoing,
            ts: 1_700_000_000,
        }
    }

    #[test]
    fn select_thread_clears_unread_and_tracks_active_messages() {
        let mut state = UiState::new();
        state.apply(UiAction::SetLoggedIn(true));
        state.apply(UiAction::UpsertThread(sample_thread("t1", "Alice")));
        state.apply(UiAction::AppendMessage {
            thread_id: "t1".into(),
            message: sample_msg("m1", "hi", false),
        });
        assert_eq!(state.threads[0].unread_count, 1);

        state.apply(UiAction::SelectThread("t1".into()));
        assert_eq!(state.threads[0].unread_count, 0);
        assert_eq!(state.active_messages().len(), 1);
        assert_eq!(state.active_messages()[0].text, "hi");
    }

    #[test]
    fn drafts_persist_per_thread_and_ignore_whitespace() {
        let mut state = UiState::new();
        state.apply(UiAction::SetDraft {
            thread_id: "t1".into(),
            text: "draft".into(),
        });
        state.apply(UiAction::SetDraft {
            thread_id: "t2".into(),
            text: "   ".into(),
        });
        assert_eq!(
            state.draft_by_thread.get("t1").map(String::as_str),
            Some("draft")
        );
        assert!(!state.draft_by_thread.contains_key("t2"));
        state.apply(UiAction::ClearDraft {
            thread_id: "t1".into(),
        });
        assert!(!state.draft_by_thread.contains_key("t1"));
    }

    #[test]
    fn logout_resets_session_and_call_state() {
        let mut state = UiState::new();
        state.apply(UiAction::SetLoggedIn(true));
        state.apply(UiAction::UpsertThread(sample_thread("t1", "Alice")));
        state.apply(UiAction::SetCallBar(CallBarState::Active {
            call_id: 7,
            peer_name: "Alice".into(),
            muted: false,
            is_video: false,
        }));
        state.apply(UiAction::SetLoggedIn(false));
        assert!(!state.logged_in);
        assert!(state.threads.is_empty());
        assert_eq!(state.call_bar, CallBarState::Idle);
    }
}
