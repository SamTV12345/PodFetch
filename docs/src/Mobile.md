# Mobile app

Podfetch also has a mobile app for Android and iOS. For Android you can download it directly from Obtainium. There is no iOS version because Apple requires a paid developer account to publish apps on the App Store, and Podfetch is a free and open source project. However if someone is willing to pay the 100€ fee I can publish it also for iOS.

On iOS you can use the official Audiobookshelf app instead: PodFetch speaks its protocol, see [Audiobookshelf API](./audiobookshelf.md).


## Downloading and installing for Android

1. Go to the [Obtainium website](https://obtainium.imranr.dev/) and download the latest obtainium.apk file.
2. Open Obtainium and put the url https://github.com/SamTV12345/PodFetch into the search bar. After that click on Search and it will say podfetch.apk is available in version x.x.x. Click on install and wait for the installation to finish.
3. Open the app and enter the url of the PodFetch instance server you want to connect to. Depending on your auth settings you might also need to enter your username and password. After that click on Connect and you should be able to see your podcasts and episodes, and they sync via the standard PodFetch API.
4. You can also download episodes for offline listening. When you are back online the app will automatically sync your downloaded episodes with the server, so you can listen to them on other devices as well.

## Waiting list

Episodes you pick from the inbox line up in the **Waiting list** tab and play one after the other. Drag an episode by its grip to move it, or sort the whole list from the `…` menu. The order is stored on the server, so the web UI shows the same list. An episode leaves the list once you have played it to the end, in any app that syncs with PodFetch.

## Library

The **Library** tab shows all your podcasts as covers. The number on a cover is how many of its episodes you have not played to the end. The button at the top right sorts them by name, newest episode or unplayed episodes, and hides the titles. Downloads and settings are in the **More** tab.

## Android Auto

The Android app shows up in Android Auto as a media app. In the car you get four tabs:

- **Continue**: the episodes you were listening to, each starting where you left off.
- **Latest**: the newest episodes of your podcasts.
- **Podcasts**: your podcasts, each opening to its episodes.
- **Playlists**: your playlists, smart playlists included.

Pick an episode and the rest of the list plays after it. The car reports where you are to the server every few seconds, so the web UI and the app pick up from there.

The car signs in with your API key, not your password, so it works the same with basic auth, OIDC (including a second factor) and a reverse proxy. Sign in to the app once on the phone; the car follows. Signing out of the app signs the car out too. If you create a new API key, open the app once so the car gets it.

Android Auto only lists apps installed from the Play Store unless you allow unknown sources: in the Android Auto settings, tap the version number a few times to turn on developer mode, then enable **Unknown sources** in its developer settings.

## Some impressions

[![Screenshot of startpage](./images/mobile1.jpeg)]

[![Screenshot of player](./images/mobile2.jpeg)]

[![Screenshot of player detail](./images/mobile3.jpeg)]

## Progressive Web App (PWA) on Android and iOS

You can also use the web UI as an installable PWA. This enables a standalone app-like experience and lock-screen media controls.

1. Open your Podfetch web UI in the mobile browser (`https://your-server/ui/`).
2. Android (Chrome/Edge): open browser menu and choose `Install app` / `Add to Home screen`.
3. iOS (Safari): open Share menu and choose `Add to Home Screen`.
4. Start playback once from the installed app. The media controls are then available from lock screen and notification controls.
