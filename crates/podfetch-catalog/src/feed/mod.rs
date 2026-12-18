//! The podcast feeds: reading them and refreshing the catalog from them.

pub mod duration_filter;
pub mod read;
pub mod sync;
pub mod youtube;

pub use read::{FeedTranscript, channel_image_url};
pub use sync::{FeedFetcher, FeedSync, FetchedFeed, HttpFeedFetcher, SyncReport};
