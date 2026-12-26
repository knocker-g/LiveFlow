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

## Later change: Super Chats with a long text

A card is as wide as its text in one line. The first fit is unchanged: up to 98% of the video and at most 1400 px. It reads the header with `scrollWidth`, and a header is stretched to its card, so a body wider than that place made the header look too wide as well and the comment was removed as `UNREPRESENTABLE_SPECIAL` instead of being drawn with smaller letters.

Only a Super Chat with a text that this fit refuses is now looked at again, with the own width of its header. Its letters become smaller down to the existing limit. What is still longer goes over the video in one longer card, up to 2200 px for the whole box (`SUPER_CHAT_MAXIMUM_WIDTH_PX`, a provisional value). Nothing is cut, wrapped or shortened. The box is measured in the same way for the candidate and for the launch, and the existing speed limit, lanes, collision and subtitle rules use it. About 208 full-width letters fit; longer texts, long headers, Super Stickers and boxes that cannot be read are removed as before.

A longer card holds its rows longer, so other Super Chats may wait longer or expire when many arrive at once. Guard: `test/wide-super-chat.test.js`, with letter widths taken from fonts and not from a browser.
