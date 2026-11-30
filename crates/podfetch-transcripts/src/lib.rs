//! Transcripts bounded context.
//!
//! Owns the episodes' transcripts: the ones a feed links to, the ones
//! generated with Whisper, their segments and the search over them, and the
//! transcription jobs.

pub mod domain;
pub mod parser;
pub mod persistence;
pub mod service;
pub mod whisper_client;
