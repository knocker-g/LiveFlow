'use strict';
// CQ-43G, CQ-44B. Counts of live comments, from the answer to the end of the drawing. Numbers only: no text, name, address or id is kept or
// looked at beyond the kind of an entry. It changes nothing that is read, parsed or shown. Comments that an answer did not hold cannot be
// known here.
// Every number is kept twice: for this Document, and for the current part (one owner: one visit of one video). Both sides of an equation are
// always taken from the same one. A new part starts at zero; the Document never does.
const names=['answers','emptyAnswers','actions','items','parsed','unsupportedGift','unsupportedPaid','unsupportedOther','placeholder','notice',
 'replacement','removal','otherAction','background','heldBack','duplicate','stopped','delivered','missing','excess'];
const ends=['Navigation','Ad','Background','Pause','Seek','Reset','Off','Surface','Other'].map(name=>'ended'+name);
const shown=['read','filtered','refused','suppressed','admitted','pending','held','moving','started','finished','interrupted',...ends,
 'expiredCollision','expiredLimit','expiredSurface','expiredPacing','expiredOther','overflow','saturated','structural','cleared','missing','excess',
 'waitCollision','waitLimit','waitSurface','waitCaption','renewed'];
const most=2147483647,zero=list=>Object.fromEntries(list.map(name=>[name,0]));
const page={source:zero(names),display:zero(shown)};
let part={source:zero(names),display:zero(shown)},parts=0;
function put(target,name,n){if(Object.hasOwn(target,name)&&Number.isSafeInteger(n)&&n>0)target[name]=Math.min(most,target[name]+n);}
function add(name,n=1){put(page.source,name,n);put(part.source,name,n);}
// The display of one owner. A display that was replaced still counts its last outcomes, for its own part and for the Document.
function open(){
 const own=part={source:zero(names),display:zero(shown)};parts=Math.min(most,parts+1);
 return Object.freeze({
  add(name,n=1){
   put(page.display,name,n);put(own.display,name,n);
   // What the display was handed is the last outcome of the answers.
   if(name==='read'){put(page.source,'delivered',n);put(own.source,'delivered',n);}
  },
  rows(now){return own===part?[['OWNER',own],['DOCUMENT',page]].map(([of,t])=>row(of,t,now)):[];}
 });
}
// The kind of an entry that did not become a comment.
function kind(action){
 if(!action||typeof action!=='object')return 'otherAction';
 const item=action.addChatItemAction?.item;
 if(!item||typeof item!=='object')return action.replaceChatItemAction?'replacement':
  action.removeChatItemAction||action.removeChatItemByAuthorAction||action.markChatItemAsDeletedAction||action.markChatItemsByAuthorAsDeletedAction?'removal':'otherAction';
 const key=Object.keys(item)[0]??'';
 if(key==='liveChatPlaceholderItemRenderer')return 'placeholder';
 if(key==='liveChatViewerEngagementMessageRenderer'||key==='liveChatModeChangeMessageRenderer')return 'notice';
 if(/Gift/.test(key))return 'unsupportedGift';
 return /Paid/.test(key)?'unsupportedPaid':'unsupportedOther';
}
function action(value,outputs){
 try{
  if(value?.addChatItemAction?.item)add('items');
  if(outputs>0)add('parsed',outputs);else add(kind(value));
 }catch{/* Counting only. */}
}
function answer(visited){add('answers');if(visited===0)add('emptyAnswers');else add('actions',visited);}
// How many comments have reached the display or were already there. The owner reads it before and after the hand-over.
function handed(){return page.source.delivered+page.source.duplicate;}
// The differences of equations that must hold, by direction: missing comments have no outcome, excess outcomes have no comment.
function gap(list){return {missing:list.reduce((s,n)=>s+Math.max(0,n),0),excess:list.reduce((s,n)=>s+Math.max(0,-n),0)};}
function row(of,t,now={}){
 const s={...t.source},d={...t.display,...now};
 Object.assign(s,gap([s.parsed-s.background-s.heldBack-s.duplicate-s.stopped-s.delivered]));
 const left=d.started+d.expiredCollision+d.expiredLimit+d.expiredSurface+d.expiredPacing+d.expiredOther+d.overflow+d.saturated+d.structural+d.cleared+d.pending+d.held;
 Object.assign(d,gap([d.read-d.filtered-d.refused-d.suppressed-d.admitted,d.admitted-left,d.started-d.finished-d.interrupted-d.moving,
  d.interrupted-ends.reduce((sum,name)=>sum+d[name],0)]));
 return Object.freeze({of,parts,source:Object.freeze(names.map(name=>s[name])),display:Object.freeze(shown.map(name=>d[name]))});
}
module.exports=Object.freeze({names:Object.freeze(names),shown:Object.freeze(shown),ends:Object.freeze(ends),add,action,answer,open,handed});
