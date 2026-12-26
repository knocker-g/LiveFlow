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

## Later change: the text of a Super Chat

The letters of a card become smaller until its text fits in one line, down to 10.5 px. A text that would need smaller letters is removed as `UNREPRESENTABLE_SPECIAL`. The header is stretched to its card, so its own width is read without that. Guard: `test/super-chat-fit.test.js`.

Member emoji in the text of a Super Chat come as pictures, as in any other comment and by the same path: the same known addresses, budget, limits, order and store, asked for ahead or at the launch. A place whose picture may come has 1.2 times the letter size before the card is measured, so a picture never changes the size of a running card. A picture that can not be asked for leaves the name of the emoji as text. The icon of a paid comment and everything of a Super Sticker stay without a request. Guard: `test/super-chat-emoji.test.js`.
