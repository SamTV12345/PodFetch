//! Transcripts bounded context.
//!
//! Owns the episodes' transcripts: the ones a feed links to, the ones
//! generated with Whisper, their segments and the search over them, and the
//! transcription jobs with the service that does them ([`backend`]). It reacts to downloads (see [`handlers`]).

pub mod backend;
pub mod domain;
pub mod handlers;
pub mod inbound;
pub mod parser;
pub mod persistence;
pub mod service;
#[cfg(all(test, feature = "sqlite"))]
mod test_db;
pub mod whisper_client;
pub mod worker;
