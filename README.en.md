# LiveFlow

[日本語](README.md)

A browser extension that shows the comments of a YouTube chat moving over the video, with the chat panel closed. It only reads. It never posts and never acts on your account.

## What it does

- Shows comments over live streams, premieres that are on air, and past streams that have a chat replay.
- Goes on by itself after an ad, after a visit to another tab, after a pause or a seek, and on the next video.
- Shows the avatars of authors, and member emoji, as pictures.
- Shows Super Chats and Super Stickers as cards, and gives members, moderators and the channel owner their own colors.
- Has a bar below the video: on and off, the current state, and a restart of the comments.

## Before you use it

- **It does not use the official API of YouTube.** It uses the chat reads of the YouTube page. This is an unofficial way, and YouTube and Google have not approved it.
- **There is no guarantee that it fits the Terms of Service of YouTube.** They restrict access by automated means. LiveFlow only reads and sends no cookies or logins, but an effect on your account can not be ruled out. Use it only if you accept that.
- A change on the side of YouTube can stop it from working at any time.
- The only official place to get it is [GitHub Releases](https://github.com/knocker-g/LiveFlow/releases). It is not in any store.

### When the distribution stops

In either of these cases the distribution stops at once, without waiting until the cause is clear.

- YouTube or Google asks for it to stop.
- There is even one report of an account restriction that may be connected with LiveFlow. The distribution is then suspended while the report is looked into.

This README will then say why, and ask you to stop using LiveFlow. A copy you have installed does not stop by itself: turn it off or remove it in the list of extensions. The distribution never starts again by itself. The person responsible for it decides, after looking into the matter.

If your account gets a warning or a restriction while you use LiveFlow, stop using it and send a [private report](https://github.com/knocker-g/LiveFlow/security/advisories/new) (you need to be signed in to GitHub). Leave out the name of the account, email addresses and cookies.

## Install and update

Install from the ZIP in the [releases](https://github.com/knocker-g/LiveFlow/releases/latest), or from a folder you built yourself. The "Source code" archives do not run as they are.

1. Unpack the ZIP in a place where it can stay.
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge) and turn on "Developer mode".
3. Choose "Load unpacked" and pick the folder that holds `manifest.json`.
4. Reload the YouTube tabs that were open.

**To update**, replace the contents of the same folder, press the reload button (↻) of LiveFlow in the list of extensions, and reload the YouTube tabs. From another folder the browser takes it for another extension, and the settings start from their defaults. Do not keep an old version turned on beside it.

**To remove it**, press "Remove" of LiveFlow in the list of extensions. Everything it kept on your device goes with it. The unpacked folder stays: delete it when you do not need it any more.

## Settings

Open them from the toolbar icon. A change applies at once, in every open YouTube tab.

| Section | Setting | Default |
|---|---|---|
| Text and appearance | Font size (auto, or manual 70–150%) | Auto |
| | Opacity (20–100%) | 80% |
| Display elements | Show avatars | On |
| | Show usernames | Off |
| | Role colors | On |
| | Super Chat cards | On |
| Other | Turn LiveFlow on when Chat closes | On |
| | Open Chat when LiveFlow turns off | On |

With avatars off, no new avatar is requested. Member emoji always come as pictures.

## Pictures

- Pictures come from `yt3.ggpht.com` and `yt4.ggpht.com`, the servers YouTube itself uses for them.
- The limits are 64 KiB for one picture and, for all tabs together, 6 requests a second, 240 a minute, 10,800 an hour, and 48 MiB an hour.
- At a limit, or when a picture can not come, an avatar is left out and an emoji appears as its name. The comments keep moving.
- "Image status" in the settings tells why new pictures rest and about when they may come back. "Copy status" puts only numbers and fixed words on the clipboard: nothing about the video, no address of a picture, no comment and no author.

## Good to know

- After a seek or an ad, and when you go from a past stream to the next video in the same tab, there can be about 20 seconds without comments, because the next read has to wait.
- Only a visible tab reads comments. A tab behind another one gets no new comments.
- After more than eight videos in a short time, the comments of the next one start late.
- With LiveFlow in two or more tabs, the reads take turns, so each tab has times without comments. Four tabs are read about every 20 seconds each.
- When YouTube answers with an error or the connection breaks, every tab stops reading for about a minute, or for the time YouTube asks for when that is longer, and then goes on by itself. After a page was closed or left in the middle of a read, the next page can also take about a minute to start.
- When the first read after that fails again, or YouTube refuses the read, that page has to be reloaded.
- When a live stream ends and becomes a past stream, the page may have to be reloaded.
- Nothing is shown for a premiere that has not started, or for a video without a chat replay. When you wait on the page for a premiere or a stream to start, the comments can begin about 45 seconds late. In a premiere they can begin during the countdown before the video.

## When something is wrong

| What you see | What to do |
|---|---|
| No comments | See whether the bar below the video is on and no ad or pause is running, and wait about a minute. If they do not come back, reload the page |
| "⋯ Starting" stays | Wait about a minute. After a page was closed or reloaded in the middle of a read, and after a connection error, it rests for about a minute and then starts by itself. If it does not, reload the page |
| "⚠ Reload" | LiveFlow stopped reading to be safe. Press it to see why, and reload after a confirmation. It never reloads by itself |
| "―" | While you wait for a premiere or a stream to start, just wait. If nothing appears within a minute after the start, press it and reload. Otherwise, press it to open "Chat status unknown". That is fine for a video without a chat. If the video has one, reload with the button that appears. It never reloads by itself |
| The comments look wrong | Press the restart button on the bar. It does not change the reading |
| No comments in any tab after an update | Reload or close every YouTube tab that was open before the update |
| No bar | See whether the extension is on and the page is a video on `www.youtube.com`, and reload. It does not run on the phone site `m.youtube.com` |

Report problems in the [issues on GitHub](https://github.com/knocker-g/LiveFlow/issues), with the version of the browser, what you did and what the bar said. Everyone can read them: leave out account details, the address of the video and the text of comments. Do not write a security problem there: send a [private report](https://github.com/knocker-g/LiveFlow/security/advisories/new) instead (see [SECURITY.md](SECURITY.md)).

## Browsers

| Browser | Support |
|---|---|
| Google Chrome on a computer | Yes. Version 123 or later is required |
| Microsoft Edge on a computer | Yes, the same |
| Quetta on Android, on the desktop site | Yes. Checked on one device: a live stream, a pause, coming back from another app, the next video, full screen, and subtitles. Mobile Desktop Profile Switcher and Narrow View, an extension that shows the player smaller, were used in these checks |
| Vivaldi on Android, on the desktop site | Works on the one device it was checked on |
| Other browsers on Android | Not checked |
| Firefox, others | No |

On Android, turn on "Desktop site" in the browser and open `www.youtube.com`. It does not run on the phone site `m.youtube.com`.

## Permissions

| Permission | Why |
|---|---|
| `storage` | Keeps the settings and the counts of requests on your device |
| `scripting` | Reads the first position of the chat from the page, for each video, and finds out whether a page that disappeared in the middle of a read is really gone |
| Access to `www.youtube.com` and `youtube.com` | Runs on the pages of YouTube and reads the chat |

They are the same as in 0.9.0. When you update from 0.1.0, `scripting` and the access to YouTube are new, and the browser may ask you to confirm them.

## Privacy

Nothing is sent to the developer or to third parties, and no cookies or logins are used. See [Privacy](docs/release/PRIVACY.en.md).

## Take part

Forks, fixes and ideas from other developers, and people who want to help maintain LiveFlow are welcome. Report problems and ideas in the [issues](https://github.com/knocker-g/LiveFlow/issues) and send fixes as pull requests. If you would like to help maintain it, say so in an issue. The rules a change has to keep are in the [guide for maintainers](docs/MAINTAINING.md#take-part).

Under the MIT License you may fork it, change it and pass it on. Whoever distributes a fork is responsible for it, and for judging the terms of YouTube.

## Development

How to build and test, and a map of the code: [docs/MAINTAINING.md](docs/MAINTAINING.md). What changed: [CHANGELOG.md](CHANGELOG.md). There are no outside libraries.

LiveFlow is under the [MIT License](LICENSE), icons included. Pictures and comments shown from YouTube belong to their owners and are not covered by it.

LiveFlow is a personal project and is not connected with YouTube or Google.
