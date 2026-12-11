<div align="center">

<img src="ui/public/logo.png" alt="" width="88" height="88">


# PodFetch

**Your podcasts on your own server: subscriptions, downloads, a player, and search across everything that was said.**

[![Build](https://github.com/SamTV12345/PodFetch/actions/workflows/pr-build.yml/badge.svg)](https://github.com/SamTV12345/PodFetch/actions/workflows/pr-build.yml)
[![Latest release](https://img.shields.io/github/v/release/SamTV12345/PodFetch)](https://github.com/SamTV12345/PodFetch/releases/latest)
[![Docker pulls](https://img.shields.io/docker/pulls/samuel19982/podfetch)](https://hub.docker.com/r/samuel19982/podfetch)
[![License](https://img.shields.io/github/license/SamTV12345/PodFetch)](LICENSE)
[![dependency status](https://deps.rs/repo/github/SamTV12345/PodFetch/status.svg)](https://deps.rs/repo/github/SamTV12345/PodFetch)

[Documentation](https://podfetch-docs.samtv.fyi/) · [Installation](https://podfetch-docs.samtv.fyi/Installation.html) · [Mobile apps](https://podfetch-docs.samtv.fyi/Mobile.html) · [Releases](https://github.com/SamTV12345/PodFetch/releases)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.webp">
  <img alt="The PodFetch home page with episodes to continue, the latest episodes and the player" src="docs/screenshots/home-light.webp">
</picture>

PodFetch is a self-hosted podcast server written in Rust with a React web app. It follows your feeds, downloads new episodes, and keeps your progress in sync across the web, your phone and the podcast apps you already use. One container, with SQLite or Postgres.

## Find the moment, not just the episode

PodFetch reads the transcripts that feeds publish (Podcasting 2.0) and can create the missing ones with any OpenAI-compatible Whisper API, including a local [whisper.cpp](https://podfetch-docs.samtv.fyi/tutorials/WhisperCpp.html). Search one word and get the second it was said. A click plays the episode from there.

<table>
  <tr>
    <td width="50%"><img alt="Search results for 'ransomware' with transcript hits and timestamps" src="docs/screenshots/search-dark.webp"></td>
    <td width="50%"><img alt="The full player with the transcript following along" src="docs/screenshots/player-dark.webp"></td>
  </tr>
  <tr>
    <td align="center"><sub>One search for podcasts, episodes and transcripts</sub></td>
    <td align="center"><sub>The transcript follows along as you listen</sub></td>
  </tr>
</table>

## Features

**Listening**
- Web player with chapters, transcripts, playback speed, sleep timer and volume up to 300 %
- Inbox for new episodes, a waiting list for what you picked, playlists and favourites
- Continue where you stopped, on every device
- Chromecast, also from a hosted server through a small [relay agent](https://podfetch-docs.samtv.fyi/Chromecast.html)
- Skips ads in any podcast: finds sponsor reads in the transcript and ad chapters, and uses SponsorBlock for YouTube-based podcasts
- Subscribes to YouTube channels and playlists as podcasts (audio via yt-dlp, included in the Docker image)
- Installable as a PWA with lock screen controls

**Your library**
- Subscribe by search (iTunes, [Podcast Index](https://podfetch-docs.samtv.fyi/podindex.html)), feed URL or OPML import, and export everything to OPML again
- Automatic downloads, retention rules, your own file naming and `.nfo` files for media centres
- Files on disk or in [S3-compatible storage](https://podfetch-docs.samtv.fyi/S3.html)
- Tags, a timeline and listening statistics
- Notifications to ntfy, Gotify, Telegram and webhooks, set up in the settings
- Your own [RSS feeds](https://podfetch-docs.samtv.fyi/rss_feed.html) of everything PodFetch downloaded

**Works with the apps you have**
- [gPodder sync](https://podfetch-docs.samtv.fyi/tutorials/GPodder.html) for AntennaPod and other gPodder clients
- [Audiobookshelf API](https://podfetch-docs.samtv.fyi/audiobookshelf.html): the official Audiobookshelf apps for Android and iOS can connect to PodFetch
- The [PodFetch app for Android](https://podfetch-docs.samtv.fyi/Mobile.html) with offline downloads
- [Kodi](https://podfetch-docs.samtv.fyi/tutorials/Kodi.html) and Mopidy

**For households and admins**
- Several users with roles and invite links
- Basic auth, [OIDC / SSO](https://podfetch-docs.samtv.fyi/tutorials/OIDC.html) or your reverse proxy's login
- Two-factor login with an authenticator app (TOTP) and recovery codes
- Runs under a sub path behind a reverse proxy, images for `amd64` and `arm64`
- In English, German, French, Spanish, Danish, Polish and Chinese. [Help translate](https://podfetch-docs.samtv.fyi/I18n.html)

<table>
  <tr>
    <td width="50%"><img alt="A podcast page with its episodes" src="docs/screenshots/podcast-light.webp"></td>
    <td width="50%"><img alt="Listening statistics" src="docs/screenshots/stats-dark.webp"></td>
  </tr>
</table>

<p align="center"><img alt="PodFetch on a phone: home, player and a podcast page" src="docs/screenshots/phone.webp" width="720"></p>

## Quick start

```yaml
# docker-compose.yml
services:
  podfetch:
    image: samuel19982/podfetch:latest
    user: ${UID:-1000}:${GID:-1000}
    ports:
      - "8000:8000"
    volumes:
      - ./podcasts:/app/podcasts
      - ./db:/app/db
    environment:
      - POLLING_INTERVAL=60
      - DATABASE_URL=sqlite:///app/db/podcast.db
```

```bash
docker compose up -d
```

Then open <http://localhost:8000> and add your first podcast. Logins, Postgres, reverse proxies and all other settings are in the [installation guide](https://podfetch-docs.samtv.fyi/Installation.html).

PodFetch is also in the Umbrel app store, and you can try it with one click:

<a href="https://go.panelalpha.com/repo/github.com/SamTV12345/PodFetch"><img src="https://go.panelalpha.com/button/github.com/SamTV12345/PodFetch.svg?style=split" alt="Try PodFetch on GO!" height="20"></a>
<a href="https://repocloud.io/details/PodFetch/"><img src="https://dnk92k33or340.cloudfront.net/deploy-20px.png" alt="Deploy on RepoCloud" height="20"></a>
<a href="https://railway.com/deploy/podfetch-template"><img src="https://railway.com/button.svg" alt="Deploy on Railway" height="20"></a>
<a href="https://www.simafri.com/en/guides/self-host-podfetch/"><img src="https://www.simafri.com/assets/img/self-host-on-simafri.svg" alt="Self-host on Simafri" height="20"></a>

The `latest` image is rebuilt on every commit to the main branch, so a tool like [Watchtower](https://github.com/containrrr/watchtower) keeps you up to date.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with the [contributing guide](https://podfetch-docs.samtv.fyi/Contributing.html). If PodFetch is useful to you, a ⭐ helps others find it.

<sub>The screenshots show a demo server with publicly available podcast feeds. Covers and episode titles belong to their creators.</sub>
