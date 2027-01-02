const test = require('node:test');
const assert = require('node:assert/strict');
const { ChatMessage, extractChatMessagesFromResponse, extractReplayChatMessagesFromResponse } = require('../src/chat-read-core.js');
const { normalizeDanmakuMessage } = require('../src/overlay-core.js');
const { classifySemanticClass } = require('../src/pending-selection.js');

// Synthetic fixtures based on parser source, not live-service captures:
// https://github.com/taizan-hokuto/pytchat/blob/master/pytchat/processors/default/renderer/base.py
// https://github.com/LuanRT/YouTube.js/blob/main/src/parser/classes/LiveChatAuthorBadge.ts
const badge = (fields) => ({ liveChatAuthorBadgeRenderer: fields });
const member = badge({ customThumbnail: { thumbnails: [{ url: 'https://example.com/member.png' }] }, tooltip: 'メンバー' });
const moderator = badge({ icon: { iconType: 'MODERATOR' }, tooltip: '任意の表示文言' });
const owner = badge({ icon: { iconType: 'OWNER' }, tooltip: '任意の表示文言' });
const renderer = (authorBadges) => ({ id: 'role-comment', authorName: { simpleText: 'Alice' },
    timestampUsec: '1710000000000000', message: { runs: [{ text: 'Keep this body' }] }, authorBadges });

for (const [role, evidence] of [['member', member], ['moderator', moderator], ['owner', owner]]) {
    test(`reliable ${role} author badge normalizes independently of message semantics`, () => {
        for (const messageType of ['text', 'superChat', 'superSticker']) {
            const message = ChatMessage.fromRenderer(renderer([evidence]), messageType);
            assert.equal(message.authorRole, role);
            assert.equal(message.message, 'Keep this body');
            assert.equal(message.messageType, messageType);
            assert.equal(normalizeDanmakuMessage(message).authorRole, role);
            assert.equal(classifySemanticClass({ rendererType: messageType === 'text' ? 'liveChatTextMessageRenderer'
                : messageType === 'superChat' ? 'liveChatPaidMessageRenderer' : 'liveChatPaidStickerRenderer',
                authorRole: message.authorRole }), messageType === 'text' ? 'NORMAL' : 'SPECIAL');
        }
    });
}

test('guest, tooltip-only, unrecognized, malformed and conflicting evidence never elevates', () => {
    const cases = [undefined, [], {}, [null], ['OWNER'], [{ icon: { iconType: 'OWNER' } }],
        [badge({ tooltip: 'Member' })], [badge({ tooltip: 'Owner', icon: { iconType: 'VERIFIED' } })],
        [badge({ icon: { iconType: 'owner' } })], [badge({ icon: { iconType: 'UNKNOWN_ROLE' } })],
        [badge({ customThumbnail: {} })], [badge({ customThumbnail: { thumbnails: [{ url: 'javascript:alert(1)' }] } })],
        [badge({ customThumbnail: { thumbnails: [{ url: 'https://example.com/member.png' }] }, icon: { iconType: 'UNKNOWN_ROLE' } })],
        [owner, moderator], [owner, moderator, member],
        [badge({ icon: { iconType: 'OWNER_X' } }), badge({ customThumbnail: { thumbnails: [{ url: 'javascript:alert(1)' }] } })]];
    for (const evidence of cases) {
        const message = ChatMessage.fromRenderer(renderer(evidence));
        assert.equal(message.authorRole, 'guest', JSON.stringify(evidence));
        assert.equal(message.message, 'Keep this body');
        assert.equal(normalizeDanmakuMessage(message).authorRole, 'guest');
    }
});

test('the streamer and a moderator who are members too keep their role, in both orders and in every kind of comment', () => {
    for (const [role, evidence] of [['moderator', moderator], ['owner', owner]]) for (const badges of [[evidence, member], [member, evidence], [member, evidence, member, evidence]]) {
        for (const messageType of ['text', 'superChat', 'superSticker']) {
            const message = ChatMessage.fromRenderer(renderer(badges), messageType);
            assert.equal(message.authorRole, role); assert.equal(normalizeDanmakuMessage(message).authorRole, role);
        }
        // Words that say the same are no evidence beside the badge of a member.
        assert.equal(ChatMessage.fromRenderer(renderer([member, badge({ tooltip: role }), badge({ icon: { iconType: role } })])).authorRole, 'member');
    }
});

test('duplicate same-role and unrelated verified badge do not change reliable role', () => {
    for (const [role, evidence] of [['member', member], ['moderator', moderator], ['owner', owner]]) {
        assert.equal(ChatMessage.fromRenderer(renderer([evidence, evidence,
            badge({ icon: { iconType: 'VERIFIED' } })])).authorRole, role);
    }
});

test('shared Live and Replay Adapter preserves source ordering and offsets for normalized roles', () => {
    const actions = [member, moderator, owner].map((evidence, index) => ({ addChatItemAction: { item: {
        liveChatTextMessageRenderer: { ...renderer([evidence]), id: String(index) }
    } } }));
    const response = (actions) => ({ continuationContents: { liveChatContinuation: { actions } } });
    assert.deepEqual(extractChatMessagesFromResponse(response(actions)).map((m) => [m.id, m.authorRole]),
        [['0', 'member'], ['1', 'moderator'], ['2', 'owner']]);
    const replay = extractReplayChatMessagesFromResponse(response([{ replayChatItemAction: {
        videoOffsetTimeMsec: '12500', actions
    } }]));
    assert.deepEqual(replay.map((m) => [m.id, m.authorRole, m.replayOffsetMsec]),
        [['0', 'member', 12500], ['1', 'moderator', 12500], ['2', 'owner', 12500]]);
    const [milestone] = extractChatMessagesFromResponse(response([{ addChatItemAction: { item: {
        liveChatMembershipItemRenderer: renderer([member])
    } } }]));
    assert.equal(milestone.authorRole, 'member');
    assert.equal(milestone.messageType, 'text');
    assert.equal(milestone.message, 'Keep this body');
});

test('a streamer or moderator who is a member too is drawn in the color of the higher role', () => {
    const { cardPage } = require('./fixtures/card-page.js');
    const look = badges => {
        const { node } = cardPage({ settings: { roleColorsEnabled: true } }).launch({ ...ChatMessage.fromRenderer(renderer(badges)), id: 'id' });
        return `${node.dataset.authorRole} ${node.style.cssText}`;
    };
    const plain = look([member]);
    for (const evidence of [moderator, owner]) { assert.equal(look([evidence, member]), look([evidence])); assert.notEqual(look([evidence, member]), plain); }
    assert.equal(look([owner, moderator]).startsWith('guest '), true);
});
