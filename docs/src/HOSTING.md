## Proxy

PodFetch automatically derives its public URL from the incoming request headers. There is no need to configure a server URL manually.

## Requirements
- Ensure your reverse proxy forwards the following headers to PodFetch:
  - `X-Forwarded-Host` — the public hostname (e.g. `podfetch.example.com`)
  - `X-Forwarded-Proto` — the protocol (`https` or `http`)
  - `X-Forwarded-Prefix` — the sub-path, if PodFetch is hosted under a sub-directory (e.g. `/podfetch`)
- Turn on websocket support in your proxy

If you host PodFetch under a sub-path without a reverse proxy that sets `X-Forwarded-Prefix`, you can set the `SUB_DIRECTORY` environment variable instead (e.g. `SUB_DIRECTORY=/podfetch`).

The websocket protocol is determined from the forwarded protocol:
- https => Secured Websocket (wss)
- http => Unsecured Websocket (ws)

# Notifications (ntfy, Gotify, Telegram, webhooks)

PodFetch can tell you about new episodes and failed downloads on your phone or
in other apps. Admins add the channels under **Settings → Notifications**, as
many as they like, and choose for each one which events it gets. **Send test**
checks a channel right away.

| Channel  | What you need                                                                                   |
|----------|-------------------------------------------------------------------------------------------------|
| ntfy     | The full topic URL, e.g. `https://ntfy.sh/my-podcasts-x7f2`, and a token for protected topics |
| Gotify   | The server address and the token of an application created for PodFetch                         |
| Telegram | A bot token from [@BotFather](https://t.me/BotFather) and the chat id (see below)               |
| Webhook  | Any URL that accepts a JSON `POST` (Home Assistant, n8n …)                                      |

Anyone who knows a public ntfy topic can read it, so pick a name that is hard
to guess or use a token.

**PodFetch address**: with it, notifications link to the episode. The settings
fill in the address you opened PodFetch at.

To find the Telegram chat id, write a message to your bot once, then open
`https://api.telegram.org/bot<bot token>/getUpdates` and copy `chat.id`.

A webhook receives:

```json
{
  "event": "episode_downloaded",
  "title": "New episode of Darknet Diaries",
  "message": "180: Conti",
  "podcast": { "id": "01a25bbf-0df3-71c4-b1f4-2da8b168d28d", "name": "Darknet Diaries" },
  "episode": { "id": "01a25bbf-1251-76a0-8c25-875a4697e389", "name": "180: Conti" },
  "url": "https://podcasts.example.com/ui/podcasts/01a25bbf-0df3-71c4-b1f4-2da8b168d28d/episodes/01a25bbf-1251-76a0-8c25-875a4697e389"
}
```

For a failed download `event` is `episode_download_failed` and the payload has
a `reason`; a test from the settings sends `"event": "test"`. Each channel is
delivered on its own: when one is down it is retried later without notifying
the others twice. A rejected token or a wrong address is logged and not retried.

## Upgrading from the Telegram environment variables

Older versions configured Telegram with `TELEGRAM_API_ENABLED`,
`TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_CHAT_ID`. If they are still set,
PodFetch turns them into a Telegram channel on the next start (once) and logs a
note. After that you can remove them and manage the channel in the settings.

# Proxying requests to the podcast servers

In some cases you also need to proxy the traffic from the PodFetch server via a proxy. For that exists the `PODFETCH_PROXY` variable. You set it to the address of your proxy.