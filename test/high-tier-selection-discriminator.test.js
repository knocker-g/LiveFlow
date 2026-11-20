// Offline characterization only. Synthetic colors below are transport witnesses,
// NOT verified YouTube red/yellow tier constants and NOT an implementation of ranking.
const test=require('node:test'),assert=require('node:assert/strict');
const read=require('../src/chat-read-core'),overlay=require('../src/overlay-core'),pending=require('../src/pending-selection');
const renderer={id:'fixture',message:{runs:[{text:'fixture'}]},headerBackgroundColor:0xff112233,bodyBackgroundColor:0xff445566};
const action={addChatItemAction:{item:{liveChatPaidMessageRenderer:renderer}}};
const response=actions=>({continuationContents:{liveChatContinuation:{actions}}});
const item=(id,at,type='liveChatPaidMessageRenderer',message={})=>pending.createPendingItem({id,enqueuedAt:at,rendererType:type,payload:{message},footprint:{width:100,height:24}});
const select=(q,extra={})=>q.evaluate({scanDepth:5,cohortMaximumItems:5,cohortMaximumSpan:50,isSafe:()=>true,policy:pending.createSpecialPreferencePolicy(),...extra});
test('Live and Replay retain source colors without assigning any canonical high tier',()=>{
 const live=read.extractChatMessagesFromResponse(response([action]))[0];
 const replay=read.extractReplayChatMessagesFromResponse(response([{replayChatItemAction:{videoOffsetTimeMsec:'1000',actions:[action]}}]))[0];
 assert.equal(live.messageType,'superChat');assert.deepEqual(live.colors,replay.colors);assert.equal(replay.replayOffsetMsec,1000);
 const p=item('paid',0,'liveChatPaidMessageRenderer',replay);assert.deepEqual(p.payload.message.colors,rendererColors());
 assert.equal('tier' in live,false);assert.equal('selectionTier' in p,false);
 assert.equal(typeof overlay.normalizeDanmakuMessage(live).colors.headerBackgroundColor,'string');
});
function rendererColors(){return {headerBackgroundColor:0xff112233,bodyBackgroundColor:0xff445566};}
test('both-safe same-cohort SPECIAL competition is selection-only, not a Drop',()=>{
 const q=pending.createPendingQueue();q.enqueue(item('ordinary-special',0));q.enqueue(item('colored-paid-candidate',1,'liveChatPaidMessageRenderer',{colors:rendererColors()}));
 const selected=select(q);assert.equal(selected.item.id,'ordinary-special');assert.equal(q.snapshot().length,2);
 assert.equal(q.confirmSuccessfulLaunch(selected.token),true);assert.equal(q.snapshot()[0].id,'colored-paid-candidate');
});
test('unsafe and unrepresentable SPECIAL cannot be rescued merely by rank',()=>{
 const q=pending.createPendingQueue();q.enqueue(item('unrepresentable',0));q.enqueue(item('blocked',1));q.enqueue(item('safe-normal',2,'liveChatTextMessageRenderer'));const discarded=[];
 const chosen=select(q,{isSafe:x=>x.id==='unrepresentable'?{discard:true,reason:'UNREPRESENTABLE_SPECIAL'}:x.id!=='blocked',onDiscard:x=>discarded.push(x)});
 assert.equal(chosen.item.id,'safe-normal');assert.equal(discarded[0].reason,'UNREPRESENTABLE_SPECIAL');assert.equal(discarded[0].count,1);assert.equal(q.snapshot()[0].id,'blocked');
});
test('SPECIAL outside oldest temporal cohort does not outrank safe NORMAL inside',()=>{
 const q=pending.createPendingQueue();q.enqueue(item('old-normal',0,'liveChatTextMessageRenderer'));q.enqueue(item('later-paid',100));assert.equal(select(q).item.id,'old-normal');
});
test('stale and hard-count removals remain FIFO independent of payment metadata',()=>{
 const q=pending.createPendingQueue();q.enqueue(item('old-paid',0));q.enqueue(item('normal',10,'liveChatTextMessageRenderer'));q.enqueue(item('new-paid',11));
 assert.deepEqual(q.pruneStale(12,5).map(x=>x.id),['old-paid']);assert.deepEqual(q.enforceHardCount(1).map(x=>x.id),['normal']);assert.equal(q.snapshot()[0].id,'new-paid');
});
