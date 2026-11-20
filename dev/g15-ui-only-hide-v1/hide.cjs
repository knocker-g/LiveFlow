'use strict';
// DEV-only presentation mutation. No Native CLOSE, iframe navigation or acquisition.
function create({realm,document,watch,player,frame,child,tabId,api,isCurrent}){
 let root,style,original,active=false,requested=false,disposed=false;
 const state={status:'OFF'};
 let apiDOM;
 try{
  const getter=(type,name)=>{const d=Object.getOwnPropertyDescriptor(realm[type].prototype,name);if(typeof d?.get!=='function')throw Error('UNSUPPORTED');return node=>Reflect.apply(d.get,node,[]);};
  const method=(type,name)=>{const fn=realm[type].prototype[name];if(typeof fn!=='function')throw Error('UNSUPPORTED');return (node,...args)=>Reflect.apply(fn,node,args);};
  const inert=Object.getOwnPropertyDescriptor(realm.HTMLElement.prototype,'inert');if(typeof inert?.get!=='function'||typeof inert?.set!=='function')throw Error('UNSUPPORTED');
  apiDOM={connected:getter('Node','isConnected'),owner:getter('Node','ownerDocument'),contains:method('Node','contains'),child:getter('HTMLIFrameElement','contentDocument'),
   closest:method('Element','closest'),style:getter('HTMLElement','style'),get:method('CSSStyleDeclaration','getPropertyValue'),priority:method('CSSStyleDeclaration','getPropertyPriority'),
   set:method('CSSStyleDeclaration','setProperty'),remove:method('CSSStyleDeclaration','removeProperty'),inert:node=>Reflect.apply(inert.get,node,[]),setInert:(node,v)=>Reflect.apply(inert.set,node,[v])};
  root=apiDOM.closest(frame,'ytd-live-chat-frame');
  if(!root||root===watch||root===player||!apiDOM.connected(root)||apiDOM.owner(root)!==document||!apiDOM.contains(watch,root)||!apiDOM.contains(root,frame)||apiDOM.contains(root,player))throw Error('UNSAFE_ROOT');
  style=apiDOM.style(root);
 }catch{return Object.freeze({ready(){},validate(){},dispose(){},set(){return false;},status:()=>({status:'UNSUPPORTED',active:false})});}
 function current(){try{return !disposed&&isCurrent()===true&&apiDOM.connected(frame)&&apiDOM.connected(root)&&apiDOM.owner(frame)===document&&apiDOM.contains(root,frame)&&apiDOM.child(frame)===child;}catch{return false;}}
 function restore(){let ok=true;if(original){
  for(const name of ['opacity','pointer-events'])try{if(apiDOM.get(style,name)===(name==='opacity'?'0':'none')&&apiDOM.priority(style,name)==='important'){
   const old=original[name];old.value?apiDOM.set(style,name,old.value,old.priority):apiDOM.remove(style,name);
  }}catch{ok=false;}
  try{if(apiDOM.inert(root)===true)apiDOM.setInert(root,original.inert);}catch{ok=false;}
 }original=null;active=false;state.status=ok?'OFF':'RESTORE_UNKNOWN';return ok;}
 function conceal(){if(active)return true;if(!current()){state.status='INELIGIBLE';return false;}
  try{original={'opacity':{value:apiDOM.get(style,'opacity'),priority:apiDOM.priority(style,'opacity')},'pointer-events':{value:apiDOM.get(style,'pointer-events'),priority:apiDOM.priority(style,'pointer-events')},inert:apiDOM.inert(root)};
   apiDOM.set(style,'opacity','0','important');apiDOM.set(style,'pointer-events','none','important');apiDOM.setInert(root,true);
   if(!current()||apiDOM.get(style,'opacity')!=='0'||apiDOM.get(style,'pointer-events')!=='none'||apiDOM.inert(root)!==true)throw Error('IDENTITY_OR_STYLE_CHANGED');active=true;state.status='CONCEALED';return true;
  }catch{const ok=restore();state.status=ok?'FAILED_RESTORED':'RESTORE_UNKNOWN';return false;}}
 function set(value){requested=value===true;return requested?conceal():restore();}
 const key='LF_UI_ONLY_HIDE_TAB_'+tabId;
 const changed=(changes,area)=>{if(area==='local'&&Object.hasOwn(changes,key))set(changes[key].newValue===true);};
 try{api.storage.onChanged.addListener(changed);api.storage.local.get(key,values=>{if(!disposed&&!api.runtime.lastError)set(values?.[key]===true);});}catch{restore();}
 return Object.freeze({set,ready(){if(requested)conceal();},validate(){if(active&&!current())restore();},dispose(){restore();disposed=true;try{api.storage.onChanged.removeListener(changed);}catch{}},status:()=>Object.freeze({status:state.status,active})});
}
module.exports=Object.freeze({create});
