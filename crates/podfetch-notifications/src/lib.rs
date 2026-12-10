//! Notifications bounded context.
//!
//! Owns the in-app notifications and the notification channels (ntfy,
//! Gotify, Telegram, webhooks) configured in the settings. It never gets
//! called by other contexts: it reacts to their events (see [`inbound`])
//! through the handlers in [`handlers`].

pub mod channel;
pub mod channels;
pub mod domain;
pub mod dto;
pub mod handlers;
pub mod inbound;
pub mod persistence;
pub mod push;
pub mod service;
