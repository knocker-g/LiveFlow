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
