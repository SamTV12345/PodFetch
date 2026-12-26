//! Skippable segments: SponsorBlock's community-submitted segments of
//! YouTube videos, ads PodFetch detects in chapters and transcripts of any
//! podcast, ads someone marked, and each user's choice of which segments the player skips.

pub mod client;
pub mod detect;
pub mod domain;
pub mod marked;
pub mod service;

pub use client::SponsorblockClient;
pub use domain::{MarkedAd, SkipPreferences, SponsorSegment, SponsorblockRepository};
pub use service::{EpisodeToCheck, SponsorblockService, SponsorblockSwitch};
