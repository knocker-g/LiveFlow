# Privacy

Applies to LiveFlow 1.0.0 (published 2026-12-28). What it collects, sends and stores is the same as in 0.9.0 (published 2026-12-26)

LiveFlow sends nothing to its developer or to third parties, and collects no usage data.

## What it talks to

| Server | Purpose | What is sent |
|---|---|---|
| The same host as the watch page, either `www.youtube.com` or `youtube.com` | Comments | The position in the chat that the page holds, and the device information the YouTube page uses (language, screen size, `visitorData` and so on) |
| `yt3.ggpht.com` | Pictures of member emoji | The address of the picture only |
| `yt4.ggpht.com` | Avatars of authors, while "Show avatars" is on | The address of the picture only |

Chat and image requests omit cookies, login credentials and the `Referer` header. LiveFlow does not follow redirects for these requests. As with any connection, the server sees your IP address and the kind of browser.

## What is kept on your device

| What | Where | How to remove it |
|---|---|---|
| Settings | Storage of the extension | "Reset settings" brings back the defaults. Removing the extension deletes them |
| Number and size of picture requests, as numbers per minute, and the state of the rest after a picture request was refused | The same | Removing the extension. A reset of the settings does not |
| Records of the reads of the chat: order, result and waiting time, the number of the tab, the number the browser gives the page, and throwaway numbers and keys that match the records with each other | Database of the extension | Each start of the reads makes one set, and only the last two reads of a set are kept. The records of pages that ended properly go when you open YouTube after the next start of the browser and the browser confirms that they are gone. Without that confirmation they stay. Removing the extension deletes all of them. A reset of the settings does not |
| The video ID that is checked when the reads of a video start | The same | Normally it goes as soon as the check ends. "When a video ID stays" below lists when it does not |
| A mark made at each start of the browser, a number without a meaning | Memory of the browser | Closing the browser |

The records of reads make sure that no read happens twice and that the time between reads is kept. They are never sent. When the result of a read could not be confirmed, the records of that page stay, so that nothing is read twice.

### When a video ID stays

When the reads of a video start, LiveFlow writes down the video ID to check which video it is, so that the same video is not checked more often than a fixed number of times. It goes when the check ends, except in these cases.

| When it stays | When it goes |
|---|---|
| The chat was not ready. The stream or premiere had not started. The page was still changing over from the video before. No chat information was found | At the next check of the same video. Without a next one, together with the "Records of the reads of the chat" above |
| The reads of a video that stayed open in the same page were handed over to a new connection inside the extension. This happens mainly with past streams, for example when you watch one to the end and play it again in the same page, or when a broken connection is made again by itself | It stays after the hand-over, whether the reads start or not. It goes together with the "Records of the reads of the chat" |
| The check was cut off, for example because the browser or the tab closed | Not by itself, and the records of that page stay as well. Removing the extension deletes them |

When more than one case applies, the video ID stays until the last of them is gone. On a page with a read whose result could not be confirmed, a video ID that is still there stays together with the records of that page.

## What is not kept

No text of comments, names of authors, pictures or login data. Pictures stay in the memory of the browser, up to a fixed number and size, so that the same picture is not requested again. They are gone when you go to another video or close the page.

"Image status" in the settings shows the picture numbers of the table above and counts that are in the memory of the open page, only while you have it open. The counts of the page are neither stored nor sent, and are gone when the page closes. Only when you press "Copy status" are those numbers and fixed words put on the clipboard. They contain no video ID, address, comment or author.
