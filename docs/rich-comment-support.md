# Rich comment support boundary

LiveFlow parses only structures confirmed by repository fixtures from the existing credentialless `get_live_chat` response. It does not add another endpoint or use Native Chat DOM as a message source.

## Implemented

- `addChatItemAction.item.liveChatTextMessageRenderer`
- ordered text runs
- author name and validated HTTP(S) author photo
- Guest fallback role
- Guest visibility and avatar preferences, applied without page reload

The normalized model carries `authorBadges`, `authorRole`, and `messageRuns`. Raw response objects are not sent to the renderer. Rendering uses DOM nodes and text nodes rather than response-derived HTML.

## Deferred pending fixture evidence

- locale-independent Member, Moderator, Owner, and current-user classification
- emoji/image runs
- Super Chat, Super Sticker, membership, and milestone renderers
- pin, replacement, and unpin actions

Their Popup controls remain disabled. Polls are outside the v1 scope. Deferred features must use the existing READ response and may not expand the READ-only network boundary.

## Later change: Super Chats with a text

A Super Chat card with a text has the letters of any other comment, also at a size that was chosen by hand, and the amount beside it has 80 % of that size. The text stays in one line and is never made smaller, cut, wrapped or shortened. A card may therefore be wider than the video: it enters at the right edge and goes on until its last letter has left at the left edge. The whole box may have up to 5760 px (`SUPER_CHAT_MAXIMUM_WIDTH_PX`, a provisional value), which is about 205 full-width letters at the usual size and fewer with larger ones. The header keeps its own limit, 98 % of the video and at most 1400 px. It is stretched to its card, so its own width is read without that.

The highest speed of such a card depends on the length of its text: the measured width of the words alone, divided by the size of their letters. Up to 40 it is the 340 px/s of any comment, up to 80 it is 360, up to 120 it is 400, up to 160 it is 440, and above that 480. The number of letters is not used. The speed by the duration, the factor for wide comments and this limit are one calculation for the candidate and for the launch, and the rate of a replay counts once. Lanes, collision and subtitle rules use the measured box and this speed.

Super Stickers, cards without a text, the ordinary look and all other comments keep their fit and their speed. Longer texts, long headers and boxes that cannot be read are removed as `UNREPRESENTABLE_SPECIAL`. A long card holds its rows longer, so other comments may wait longer or expire when many arrive at once. Guard: `test/wide-super-chat.test.js`, with letter widths taken from fonts and not from a browser.

Member emoji in the text of a Super Chat come as pictures, as in any other comment and by the same path: the same known addresses, budget, limits, order and store, asked for ahead or at the launch. A place whose picture may come has 1.2 times the letter size before the card is measured, so the length of the card, its speed and its proof already count it; a picture never changes the size of a running card. A picture that can not be asked for leaves the name of the emoji as text. The icon of a paid comment and everything of a Super Sticker stay without a request. Guard: `test/super-chat-emoji.test.js`.

## Later change: letters on a small picture

While the size of the letters is left to the program, a video that is less than 432 px high in the player's own lengths has letters of 25 px in rows of 28 px, in place of 28 px in rows of 32 px. From 464 px the usual size is back, and between the two the size before stays; it begins with the usual one. The height is read after the scale around the player has been taken out, so a browser or a window that draws the player smaller changes nothing. Neither the browser nor the device is asked for. A size chosen by hand is never changed.

The size belongs to the surface as it was placed. It is read again only when the surface is placed anew without running comments, so a running comment keeps its size and place. The candidate, its proof, the lanes, the rows kept for captions, the places of icons and emoji and the launch read it from one function. From 224 px up to 256 px the usual size stays, because the smaller row would be the eighth one there and the rule that leaves three rows to waiting paid comments begins at eight; this part is left only at less than 216 px or from 264 px, so its two ends do not switch back and forth either. Speed, order, density, the longest card and the rules of collision are the same. The values are `SMALL_SURFACE_METRICS` and `nextSurfaceSize`. Guard: `test/small-surface-letters.test.js`.

## Later change: comments of many member emoji

A comment may have 300 letters. The reader of the chat gives a member emoji the length of its name, so 26 emoji with names of 12 letters were too long, although each is drawn as wide as about one letter. Up to 300 letters counted in that way nothing is different. Above it a comment is counted a second time: each member emoji is one letter, and everything else, also an emoji of the platform or one from an address that is not known, counts as before. It is shown when all together are at most 300 and the emoji at most 200 (`DANMAKU_MAX_EMOJI_PLACES`, provisional). The second count reads at most 9,600 UTF-16 units of text beside the emoji, and both counts stop as soon as the answer is known.

In such a comment each member emoji has a place of 1.2 times the letter size, whatever is known of its picture, and its name is given to assistive technology only. A place whose picture does not come has the sign of a missing picture, also when the images rest, end or are not there at all: such a comment may consist of nothing else. This holds for usual comments and for the text of a Super Chat, whose longest card stays 5760 px. Requests, their budget, their order and the number of waiting images are the same, so of many different pictures some may not come. Guard: `test/emoji-places.test.js`.
