# LiveFlow (draft of the description)

> A draft from before publication. It decides nothing about publishing, about terms of service, or about security.

A browser extension that shows the comments of a YouTube chat moving over the video, with the chat panel closed. It only reads. It never posts and never acts on your account.

## What it does

- Shows comments over live streams, premieres that are on air, and past streams that have a chat replay.
- Goes on by itself after an ad, after a visit to another tab, after a pause or a seek, and on the next video.
- Shows the avatars of authors, and member emoji, as pictures.
- Shows Super Chats and Super Stickers as cards, and gives members, moderators and the channel owner their own colors.
- Has a bar below the video: on and off, the current state, and a restart of the comments.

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

## Good to know

- After a seek or an ad there can be about 20 seconds without comments, because YouTube sets the time of the next read.
- After more than eight videos in a short time, the comments of the next one start late.
- With LiveFlow in two or more tabs, the reads take turns, so each tab has times without comments. Four tabs are read about every 20 seconds each.
- When YouTube answers with an error or the connection breaks, every tab stops reading for about a minute, or for the time YouTube asks for when that is longer, and then goes on by itself. After a page was closed or left in the middle of a read, the next page can also take about a minute to start.
- When the first read after that fails again, or YouTube refuses the read, that page has to be reloaded.
- "⚠ Reload" on the bar means that LiveFlow stopped reading to be safe. Press it to see why. You can then reload the page after a confirmation. It never reloads by itself.
- When a live stream ends and becomes a past stream, the page may have to be reloaded.

## Browsers

Checked with Google Chrome on a computer. Other browsers have not been checked.
