# Privacy (draft)

> A draft from before publication. The final text is decided at publication.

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
| Number and size of picture requests, as numbers per minute | The same | Removing the extension. A reset of the settings does not |
| Records of the reads of the chat: order, result and waiting time, the number of the tab, and the number the browser gives the page. The video ID stays only for a video whose chat was not ready | Database of the extension | Only the last two reads of a video are kept. The records of pages that ended properly go when you open YouTube after the next start of the browser and the browser confirms that they are gone. Removing the extension deletes all of them |
| A mark made at each start of the browser, a number without a meaning | Memory of the browser | Closing the browser |

The records of reads make sure that no read happens twice and that the time between reads is kept. They are never sent. When the result of a read could not be confirmed, the records of that page stay, so that nothing is read twice.

## What is not kept

No text of comments, names of authors, pictures or login data. Pictures stay in the memory of the browser, up to a fixed number and size, so that the same picture is not requested again. They are gone when you go to another video or close the page.
