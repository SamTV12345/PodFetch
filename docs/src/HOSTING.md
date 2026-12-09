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

# Telegram

PodFetch can also send messages via Telegram if a new episode was downloaded.

To enable it you need to set the following variables:

| Variable             | Description                                                    | example                          |
|----------------------|----------------------------------------------------------------|----------------------------------|
| TELEGRAM_BOT_TOKEN   | The Bot token that you can acquire from Botfather with /newbot | asdj23:hsifuhi234klerlf...sadasd |
| TELEGRAM_BOT_CHAT_ID | The chat id of the chat where the bot should send the messages | 123456789                        |
| TELEGRAM_API_ENABLED | If the telegram api should be enabled.                         | true                             |

You can acquire the Telegram Bot chat id with the following steps:
1. Write a message to the bot
2. Open the following url in your browser: [Telegram API page](https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates)
3. Search for the chat id in the response


# Push notifications (ntfy, Gotify, webhooks)

PodFetch sends a push notification when a new episode was downloaded and
when a download failed. Set the variables of the channels you use; every
configured channel gets every notification.

| Variable     | Description                                                                 | example                              |
|--------------|-----------------------------------------------------------------------------|--------------------------------------|
| NTFY_URL     | The full URL of your [ntfy](https://ntfy.sh) topic                         | https://ntfy.sh/my-podcasts-x7f2     |
| NTFY_TOKEN   | An access token, only for protected topics                                  | tk_AgQdq7mVBoFD37zQVN29RhuMzNIz2     |
| GOTIFY_URL   | The address of your [Gotify](https://gotify.net) server                     | https://gotify.example.com           |
| GOTIFY_TOKEN | The token of a Gotify application created for PodFetch                      | AQpvD1gKYsBuXz-                      |
| WEBHOOK_URL  | Any URL that accepts a JSON `POST` (Home Assistant, n8n, Discord bridges …) | https://hooks.example.com/podfetch   |
| PUBLIC_URL   | The address you open PodFetch at. Notifications then link to the episode    | https://podcasts.example.com         |

Anyone who knows a public ntfy topic can read it, so pick a name that is hard
to guess or use a token.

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
a `reason`. Notifications that fail because the server is down are retried;
a rejected token or a wrong address is logged and not retried.

# Proxying requests to the podcast servers

In some cases you also need to proxy the traffic from the PodFetch server via a proxy. For that exists the `PODFETCH_PROXY` variable. You set it to the address of your proxy.