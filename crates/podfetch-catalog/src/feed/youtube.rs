//! YouTube channels and playlists as podcasts.
//!
//! YouTube publishes an Atom feed for every channel and playlist
//! (`/feeds/videos.xml?channel_id=…` / `?playlist_id=…`, the newest 15
//! videos). A channel or playlist link is turned into that feed when it is
//! added, and the feed into RSS when it is fetched, so the rest of the
//! catalog treats it like any podcast. The audio itself comes from yt-dlp
//! (see `podfetch_media::youtube`).

use atom_syndication::Feed;
use regex::Regex;
use rss::extension::itunes::ITunesItemExtensionBuilder;
use rss::{ChannelBuilder, EnclosureBuilder, GuidBuilder, ImageBuilder, ItemBuilder};
use std::sync::LazyLock;

const FEED_BASE: &str = "https://www.youtube.com/feeds/videos.xml";

/// What a YouTube link points at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum YoutubeLink {
    /// Already a feed: `…/feeds/videos.xml?…`.
    Feed(String),
    Channel(String),
    Playlist(String),
    /// A page that names the channel only in its HTML: `/@handle`,
    /// `/c/name`, `/user/name`.
    Page(String),
}

fn is_youtube_host(host: &str) -> bool {
    matches!(
        host.trim_start_matches("www.").trim_start_matches("m."),
        "youtube.com" | "music.youtube.com"
    )
}

/// What `url` is on YouTube, if it is a channel, playlist or their feed.
pub fn classify(url: &str) -> Option<YoutubeLink> {
    let parsed = url::Url::parse(url.trim()).ok()?;
    if !is_youtube_host(parsed.host_str()?) {
        return None;
    }
    let query = |key: &str| {
        parsed
            .query_pairs()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.into_owned())
    };
    let mut segments = parsed
        .path_segments()?
        .filter(|segment| !segment.is_empty());
    let first = segments.next().unwrap_or_default();
    match first {
        "feeds" => Some(YoutubeLink::Feed(parsed.to_string())),
        "channel" => segments
            .next()
            .filter(|id| is_channel_id(id))
            .map(|id| YoutubeLink::Channel(id.to_string())),
        "playlist" | "watch" => query("list").map(YoutubeLink::Playlist),
        "c" | "user" => segments
            .next()
            .map(|_| YoutubeLink::Page(parsed.to_string())),
        handle if handle.starts_with('@') => Some(YoutubeLink::Page(format!(
            "https://www.youtube.com/{handle}"
        ))),
        _ => None,
    }
}

fn is_channel_id(id: &str) -> bool {
    id.len() == 24
        && id.starts_with("UC")
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn channel_feed(channel_id: &str) -> String {
    format!("{FEED_BASE}?channel_id={channel_id}")
}

pub fn playlist_feed(playlist_id: &str) -> String {
    format!("{FEED_BASE}?playlist_id={playlist_id}")
}

/// Whether `url` is a YouTube feed, which is Atom and needs converting.
pub fn is_youtube_feed(url: &str) -> bool {
    matches!(classify(url), Some(YoutubeLink::Feed(_)))
}

/// Whether `url` is the feed of a playlist (not of a channel).
#[allow(clippy::unwrap_used)] // baseline: this `unwrap()` predates the lint; use `?` when you next change it
pub fn is_playlist_feed(url: &str) -> bool {
    is_youtube_feed(url) && url.contains("playlist_id=")
}

static CHANNEL_ID: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r#"(?:"(?:channelId|externalId|browseId)"\s*:\s*"|youtube\.com/channel/|itemprop="identifier" content=")(UC[0-9A-Za-z_-]{22})"#,
    )
    .expect("the channel id pattern is a valid regex")
});
static OG_IMAGE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"<meta\s+property="og:image"\s+content="([^"]+)""#)
        .expect("the og:image pattern is a valid regex")
});

/// The channel a channel page belongs to, from its HTML.
pub fn channel_id_in_page(html: &str) -> Option<String> {
    CHANNEL_ID
        .captures(html)
        .map(|captures| captures[1].to_string())
}

/// The channel's avatar, from its page's HTML.
pub fn image_in_page(html: &str) -> Option<String> {
    OG_IMAGE
        .captures(html)
        .map(|captures| captures[1].replace("&amp;", "&"))
}

/// The watch page of a video, which stands in as the episode's enclosure.
pub use common_infrastructure::youtube::video_of_watch_url;

pub fn watch_url(video_id: &str) -> String {
    format!("https://www.youtube.com/watch?v={video_id}")
}

fn media_value<'a>(
    entry: &'a atom_syndication::Entry,
    path: &[&str],
) -> Option<&'a atom_syndication::extension::Extension> {
    let (first, rest) = path.split_first()?;
    let mut current = entry.extensions().get("media")?.get(*first)?.first()?;
    for name in rest {
        current = current.children().get(*name)?.first()?;
    }
    Some(current)
}

/// Turns a YouTube Atom feed into RSS the catalog reads like any podcast:
/// each video an episode whose enclosure is its watch page, its guid the
/// `yt:video:ID` YouTube uses (so SponsorBlock knows the video), its image
/// the video's thumbnail.
pub fn atom_to_rss(
    atom: &str,
    thumbnail_as_cover: bool,
) -> Result<String, atom_syndication::Error> {
    let feed: Feed = atom.parse()?;
    let link = feed
        .links()
        .iter()
        .find(|link| link.rel() == "alternate")
        .map_or_else(String::new, |link| link.href().to_string());
    let author = feed
        .authors()
        .first()
        .map(|author| author.name().to_string());

    let items: Vec<rss::Item> = feed
        .entries()
        .iter()
        .filter_map(|entry| {
            let video_id = entry
                .extensions()
                .get("yt")
                .and_then(|yt| yt.get("videoId"))
                .and_then(|values| values.first())
                .and_then(|value| value.value().map(str::to_string))
                .or_else(|| entry.id().strip_prefix("yt:video:").map(str::to_string))?;
            let thumbnail = media_value(entry, &["group", "thumbnail"])
                .and_then(|thumbnail| thumbnail.attrs().get("url").cloned());
            let description = media_value(entry, &["group", "description"])
                .and_then(|description| description.value().map(str::to_string))
                .unwrap_or_default();
            let url = watch_url(&video_id);
            Some(
                ItemBuilder::default()
                    .title(Some(entry.title().value.clone()))
                    .link(Some(url.clone()))
                    .guid(Some(
                        GuidBuilder::default()
                            .value(format!("yt:video:{video_id}"))
                            .permalink(false)
                            .build(),
                    ))
                    .pub_date(Some(
                        entry.published().unwrap_or(entry.updated()).to_rfc2822(),
                    ))
                    .description(Some(description))
                    .enclosure(Some(
                        EnclosureBuilder::default()
                            .url(url)
                            .length("0".to_string())
                            .mime_type("audio/mp4".to_string())
                            .build(),
                    ))
                    .itunes_ext(Some(
                        ITunesItemExtensionBuilder::default()
                            .image(thumbnail)
                            .build(),
                    ))
                    .build(),
            )
        })
        .collect();

    // A playlist has no avatar: its newest video's thumbnail stands in. A
    // channel's avatar is taken from its page when it is added.
    let image = thumbnail_as_cover
        .then(|| {
            items
                .first()
                .and_then(|item| item.itunes_ext())
                .and_then(|ext| ext.image().map(str::to_string))
        })
        .flatten();

    let mut channel = ChannelBuilder::default()
        .title(feed.title().value.clone())
        .link(link.clone())
        .description(author.clone().unwrap_or_default())
        .items(items)
        .build();
    if let Some(image) = image {
        channel.set_image(Some(
            ImageBuilder::default()
                .url(image)
                .title(feed.title().value.clone())
                .link(link)
                .build(),
        ));
    }
    Ok(channel.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv"/>
 <id>yt:channel:abcdefghijklmnopqrstuv</id>
 <yt:channelId>UCabcdefghijklmnopqrstuv</yt:channelId>
 <title>Some Channel</title>
 <link rel="alternate" href="https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"/>
 <author><name>Some Channel</name><uri>https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv</uri></author>
 <published>2015-01-01T00:00:00+00:00</published>
 <entry>
  <id>yt:video:dQw4w9WgXcQ</id>
  <yt:videoId>dQw4w9WgXcQ</yt:videoId>
  <yt:channelId>UCabcdefghijklmnopqrstuv</yt:channelId>
  <title>A video &amp; more</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"/>
  <author><name>Some Channel</name></author>
  <published>2026-12-01T08:00:00+00:00</published>
  <updated>2026-12-02T08:00:00+00:00</updated>
  <media:group>
   <media:title>A video &amp; more</media:title>
   <media:content url="https://www.youtube.com/v/dQw4w9WgXcQ?version=3" type="application/x-shockwave-flash" width="640" height="390"/>
   <media:thumbnail url="https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" width="480" height="360"/>
   <media:description>What the video is about.</media:description>
  </media:group>
 </entry>
</feed>"#;

    #[test]
    fn recognises_channel_playlist_and_page_links() {
        let channel = "UCabcdefghijklmnopqrstuv";
        assert_eq!(
            classify(&format!("https://www.youtube.com/channel/{channel}/videos")),
            Some(YoutubeLink::Channel(channel.into()))
        );
        assert_eq!(
            classify("https://youtube.com/playlist?list=PL123"),
            Some(YoutubeLink::Playlist("PL123".into()))
        );
        assert_eq!(
            classify("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL9"),
            Some(YoutubeLink::Playlist("PL9".into()))
        );
        assert_eq!(
            classify("https://m.youtube.com/@SomeHandle/videos?x=1"),
            Some(YoutubeLink::Page(
                "https://www.youtube.com/@SomeHandle".into()
            ))
        );
        assert!(matches!(
            classify("https://www.youtube.com/c/Name"),
            Some(YoutubeLink::Page(_))
        ));
        assert!(is_youtube_feed(&channel_feed(channel)));
        // A single video is no podcast; other sites aren't YouTube.
        assert_eq!(
            classify("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
            None
        );
        assert_eq!(classify("https://example.com/@handle"), None);
        assert_eq!(classify("https://www.youtube.com/channel/not-an-id"), None);
    }

    #[test]
    fn finds_the_channel_and_avatar_in_a_page() {
        let html = r#"<html><head><meta property="og:image" content="https://yt3.example/avatar=s900?a=1&amp;b=2">
            <link rel="canonical" href="https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"></head>"#;
        assert_eq!(
            channel_id_in_page(html).as_deref(),
            Some("UCabcdefghijklmnopqrstuv")
        );
        assert_eq!(
            image_in_page(html).as_deref(),
            Some("https://yt3.example/avatar=s900?a=1&b=2")
        );
        assert_eq!(
            channel_id_in_page(r#"{"externalId":"UCabcdefghijklmnopqrstuv"}"#).as_deref(),
            Some("UCabcdefghijklmnopqrstuv")
        );
        assert_eq!(channel_id_in_page("<html>consent</html>"), None);
    }

    #[test]
    fn turns_the_atom_feed_into_a_podcast_feed() {
        let rss = atom_to_rss(FEED, false).unwrap();
        let channel = rss::Channel::read_from(rss.as_bytes()).unwrap();
        assert_eq!(channel.title(), "Some Channel");
        assert!(channel.image().is_none());
        let item = &channel.items()[0];
        assert_eq!(item.title(), Some("A video & more"));
        assert_eq!(
            item.guid().map(rss::Guid::value),
            Some("yt:video:dQw4w9WgXcQ")
        );
        assert_eq!(
            item.enclosure().map(rss::Enclosure::url),
            Some("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        );
        assert_eq!(item.description(), Some("What the video is about."));
        assert_eq!(item.pub_date(), Some("Tue, 1 Dec 2026 08:00:00 +0000"));
        assert_eq!(
            item.itunes_ext().and_then(|ext| ext.image()),
            Some("https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg")
        );
        // SponsorBlock finds the video by the guid.
        assert_eq!(
            common_infrastructure::youtube::extract_youtube_video_id(
                item.link(),
                item.guid().map(rss::Guid::value),
                None
            )
            .as_deref(),
            Some("dQw4w9WgXcQ")
        );
    }

    #[test]
    fn a_playlist_takes_its_newest_thumbnail_as_cover() {
        let rss = atom_to_rss(FEED, true).unwrap();
        let channel = rss::Channel::read_from(rss.as_bytes()).unwrap();
        assert_eq!(
            channel.image().map(rss::Image::url),
            Some("https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg")
        );
    }

    #[test]
    fn reads_the_video_of_a_watch_url() {
        assert_eq!(
            video_of_watch_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3").as_deref(),
            Some("dQw4w9WgXcQ")
        );
        assert_eq!(
            video_of_watch_url("https://youtu.be/dQw4w9WgXcQ").as_deref(),
            Some("dQw4w9WgXcQ")
        );
        assert_eq!(video_of_watch_url("https://example.com/watch?v=x"), None);
    }
}
