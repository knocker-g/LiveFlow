
'use strict';
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {setup,payload,stableReplay} = require('./d10-a1-test.cjs');
const {crossTarget} = require('./d10-r-discrimination-fixture.cjs');
const {inject} = require('./d5-test.cjs');
const {STORAGE_KEY} = require('../../../src/settings-core.js');

function uiDOM({h,realm}, {off=false, deferredSettings=false, placement=true} = {}) {
    const doc = realm.document, observers = [];
    h.f.watch.querySelectorAll = () => [];
    let controller; const bindings=[];
    realm.fixtureCaptureUI = (value,kind) => {if(kind==="binding")bindings.push(value);else controller=value;};
    vm.runInContext(`{
        const original = Object.freeze, capture = globalThis.fixtureCaptureUI;
        delete globalThis.fixtureCaptureUI;
        Object.freeze = value => {
            if (value && Object.hasOwn(value,'invalidate') && Object.hasOwn(value,'schedule') &&
                Object.hasOwn(value,'enabled') && Object.hasOwn(value,'ready')) {
                capture(value);
            }else if(value&&Object.hasOwn(value,'setIndicator')&&Object.hasOwn(value,'setEnabled')&&Object.hasOwn(value,'detach')){
                capture(value,'binding');
            }
            return original(value);
        };
    }`,realm);
    const mutations = records => {
        for (const observer of observers) {
            if (!observer.active || !observer.options?.attributeFilter?.includes('class')) continue;
            observer.records.push(...records);
            if (observer.queued) continue;
            observer.queued = true;
            realm.queueMicrotask(() => {
                observer.queued = false;
                const batch = observer.takeRecords();
                if (observer.active && batch.length) observer.callback(batch);
            });
        }
    };
    realm.MutationObserver = class {
        constructor(callback) { this.callback = callback; this.records = []; observers.push(this); }
        observe(_document,options) { this.active = true; this.options = options; }
        takeRecords() { return this.records.splice(0); }
        disconnect() { this.active = false; this.takeRecords(); }
    };
    const baseElement = doc.createElement.bind(doc);
    let uiBuilding = false, listeners = 0, placements = 0, ownEffects = 0;
    class Node {
        constructor(name) {
            this.name = name; this.childNodes = []; this.parentNode = null;
            this.ownerDocument = doc; this.dataset = {}; this.attributes = new Map();
            this.handlers = new Map(); this.disabled = false;
        }
        get nodeType() { return this.name === '#text' ? 3 : 1; }
        get isConnected() { return this === head || roots.includes(this) || !!this.parentNode?.isConnected; }
        get parentElement() { return this.parentNode; }
        get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this)+1] ?? null; }
        contains(node) { return node === this || this.childNodes.some(child => child.contains(node)); }
        setAttribute(name,value) { this.attributes.set(name,value); }
        getAttribute(name) { return this.attributes.get(name) ?? null; }
        addEventListener(type,listener) {
            this.handlers.set(type,listener);
            if (type === 'click') listeners++;
        }
        insertBefore(node,before) {
            const at = before === null ? this.childNodes.length : this.childNodes.indexOf(before);
            assert.ok(at >= 0);
            const notify = this.isConnected;
            this.childNodes.splice(at,0,node); node.parentNode = this;
            if (notify) {
                if (node.id === 'liveflow-management-bar') placements++;
                ownEffects++;
                mutations([{type:'childList',target:this,addedNodes:[node],removedNodes:[]}]);
                follow?.(this,node);
            }
        }
        removeChild(node) {
            const index = this.childNodes.indexOf(node);
            assert.ok(index >= 0);
            this.childNodes.splice(index,1); node.parentNode = null;
            if (this.isConnected) mutations([{type:'childList',target:this,addedNodes:[],removedNodes:[node]}]);
        }
        appendChild(node) { this.insertBefore(node,null); }
        append(...nodes) { for (const node of nodes) this.appendChild(node); }
        querySelectorAll(selector) { return descendants(this).filter(node => selector === '#below' && node.id === 'below'); }
    }
    function descendants(node) { return node.childNodes.flatMap(child => [child,...descendants(child)]); }
    function watch() {
        const root = new Node('watch'), below = new Node('div');
        below.id = 'below'; root.appendChild(below);
        return root;
    }
    const head = new Node('head');
    let roots = [], follow = null;
    roots = placement?[watch()]:[];
    doc.head = head;
    doc.querySelectorAll = selector => selector === 'ytd-watch-flexy' ? roots : [];
    doc.getElementById = id => [head,...roots].flatMap(descendants).find(node => node.id === id) ?? null;
    doc.createElement = tag => {
        if (tag === 'style' && !doc.getElementById('liveflow-management-bar-style')) {
            uiBuilding = true;
            return new Node(tag);
        }
        return uiBuilding ? new Node(tag) : baseElement(tag);
    };
    // Bar is created detached before its style; its accessibility label is
    // the boundary between UI construction and existing renderer allocations.
    const createElement = doc.createElement;
    let barElements = 0;
    doc.createElement = tag => {
        if (!doc.getElementById('liveflow-management-bar-style') && barElements < 5 && tag !== 'style') {
            barElements++;
            return new Node(tag);
        }
        const node = createElement(tag);
        if (tag === 'style') uiBuilding = false;
        return node;
    };
    doc.createTextNode = value => doc.getElementById('liveflow-management-bar-style') ? {textContent:value,nodeType:3} : Object.assign(new Node('#text'),{data:value});
    realm.uiMutationFollow = value => {follow=value;};
    let initialReply, adds = 0, removes = 0, writes = 0;
    const settingsListeners = new Set();
    const initial = {displayEnabled:!off};
    const area = {
        get(_key,reply) {
            if (deferredSettings && !initialReply) initialReply=reply;
            else reply({[STORAGE_KEY]:initial});
        },
        set(_value,reply) { writes++; reply(); }
    };
    h.api.storage={local:area,onChanged:{
        addListener(fn){adds++;settingsListeners.add(fn);},
        removeListener(fn){removes++;settingsListeners.delete(fn);}
    }};
    return {
        bindings:()=>bindings.slice(),
        showAndSchedule(){roots=[watch()];controller.schedule();},
        bar:()=>doc.getElementById('liveflow-management-bar'),
        findButton(bar){return descendants(bar).find(item=>item.name==='button');},
        replace(){roots=[watch()];mutations([{type:'childList',target:roots[0],addedNodes:[],removedNodes:[]}]);},
        foreign(){roots=[watch(),watch()];mutations([{type:'childList',target:roots[0],addedNodes:[],removedNodes:[]}]);},
        release(){initialReply?.({[STORAGE_KEY]:initial});},
        settings(value){for(const fn of settingsListeners)fn({[STORAGE_KEY]:{newValue:{displayEnabled:value}}},'local');},
        emit:mutations,
        follow(value){follow=value;},
        stats:()=>({adds,removes,writes,listeners,placements,ownEffects})
    };
}
const counts=t=>({main:t.h.injections.length,read:t.h.requests.length,
    animations:t.launches.filter(x=>x==='liveflow-danmaku').length,
    admits:t.messages('D_SOURCE_ADMITTED').length,
    claims:t.messages('D_ACCOUNT').filter(p=>p.action==='CLAIM').length,
    begins:t.messages('D_ACCOUNT').filter(p=>p.action==='BEGIN').length,public:t.publications.length});
const press=button=>button.handlers.get('click')({currentTarget:button});

async function display(shell,off,replay=true) {
    let ui;
    const t=await setup(shell,{mode:()=>replay,configure(env){ui=uiDOM(env,{off});}});
    const bar=ui.bar(); assert.ok(bar);
    assert.equal(bar.dataset.enabled,String(!off));
    assert.equal(bar.dataset.readState,'active');
    const initial=counts(t);
    assert.deepEqual([initial.main,initial.read,initial.admits,initial.claims,initial.begins],[1,1,1,1,1]);
    await t.h.answer(0,replay?payload('fixture-follow'):t.h.livePayload('fixture-follow'));await t.flush();
    assert.equal(counts(t).animations,off?0:1);
    assert.equal(t.publications.length,0);
    if(!off){press(ui.findButton(bar));await t.flush();assert.equal(bar.dataset.enabled,"false");assert.equal(counts(t).animations,1);}
    if (off) {
        const btn=ui.findButton(bar);
        ui.settings(true);assert.equal(bar.dataset.enabled,'false');
        press(btn);await t.flush();
        assert.equal(bar.dataset.enabled,'true');
        assert.deepEqual(counts(t),initial);
        press(btn);await t.flush();
        assert.equal(bar.dataset.enabled,'false');
        assert.equal(ui.stats().writes,2);
    }
    assert.equal(ui.bar(),bar);
    assert.deepEqual([ui.stats().adds,ui.stats().listeners],[1,1]);
    return {initial,after:counts(t),counts:ui.stats()};
}

async function independence(shell) {
    let ui, ready=false;
    const t=await setup(shell,{configure(env){
        ui=uiDOM(env,{off:true,deferredSettings:true});
        inject(env.h,({watch})=>{if(!ready)delete watch.contents.twoColumnWatchNextResults.conversationBar;});
    }});
    const bar=ui.bar();assert.ok(bar);assert.equal(bar.dataset.readState,'idle');
    const btn=ui.findButton(bar);assert.equal(btn.disabled,true);
    press(btn);assert.equal(ui.stats().writes,0);
    ui.settings(true);ui.release();await t.flush();
    assert.equal(bar.dataset.enabled,'true');
    press(btn);await t.flush();assert.equal(bar.dataset.enabled,'false');
    assert.equal(counts(t).read,0);assert.equal(ui.stats().adds,1);
    ui.foreign();await t.flush();assert.equal(ui.bar(),null);
    press(btn);assert.equal(ui.stats().writes,1);
    ui.replace();await t.flush();assert.equal(ui.bar(),bar);
    assert.equal(bar.dataset.enabled,'false');
    t.emit('pagehide');await t.flush();
    assert.equal(ui.bar(),null);assert.equal(ui.stats().removes,1);
    return {counts:counts(t),ui:ui.stats()};
}


async function detachedConditions(shell){
    let ui;
    const port=await setup(shell,{editWorker(packet){return packet.kind==='D_ROUTE'?null:packet;},
        configure(env){ui=uiDOM(env);}});
    assert.ok(ui.bar());assert.equal(ui.bar().dataset.readState,'idle');
    assert.equal(counts(port).main,0);
    const media=await setup(shell,{configure(env){
        ui=uiDOM(env);
        env.h.f.value(env.h.r.video).readyState=1;
    }});
    const bar=ui.bar();assert.ok(bar);assert.equal(counts(media).main,0);
    media.emit('seeking');await media.flush();
    assert.equal(ui.bar(),bar);
    const player=media.h.f.value(media.h.r.player);
    const previous=player.queries['video.html5-main-video, video'];
    player.queries['video.html5-main-video, video']=[];
    media.emit('canplay');await media.flush();
    assert.equal(ui.bar(),bar);assert.equal(counts(media).main,0);
    player.queries['video.html5-main-video, video']=previous;
    media.emit('pagehide');await media.flush();assert.equal(ui.bar(),null);
    return {port:counts(port),media:counts(media)};
}

async function mutation(shell,kind) {
    let ui, ready=false;
    const t=await setup(shell,{configure(env){
        ui=uiDOM(env,{placement:false});
        inject(env.h,({root})=>{if(!ready)root.data=null;});
    }});
    assert.equal(counts(t).main,1);
    assert.ok(t.diagnostics.some(row=>row[3]==='SOURCE_NOT_READY'));
    assert.equal(ui.bar(),null);
    ready=true;
    t.h.advanceClock(250);
    await t.flush();
    const external={type:'childList',target:{},addedNodes:[{}],removedNodes:[]};
    if (kind==='external') ui.emit([external]);
    if (kind==='unknown') ui.emit([{type:'attributes',target:{}}]);
    if (['own','mixed','secondary'].includes(kind)){
        if (kind==='mixed') ui.follow((_parent,node)=>{if(node.id==='liveflow-management-bar')ui.emit([external]);});
        if (kind==='secondary') ui.follow((_parent,node)=>{
            if(node.id==='liveflow-management-bar')t.realm.queueMicrotask(()=>ui.emit([external]));
        });
        ui.showAndSchedule();
    }
    await t.flush();
    assert.equal(counts(t).main,['none','own'].includes(kind)?1:2);
    assert.equal(counts(t).read,['none','own'].includes(kind)?0:1);
    if (kind==='secondary') {
        for(let i=0;i<5;i++)ui.emit([external]);
        await t.flush();
        assert.equal(counts(t).main,2);
    }
    return {effects:counts(t),ui:ui.stats()};
}


async function turnover(shell) {
    let ui, target='target';
    const t=await setup(shell,{source:()=>target,configure(env){ui=uiDOM(env,{off:true});}});
    const bar=ui.bar(), button=ui.findButton(bar), old=ui.bindings()[0];
    assert.ok(bar&&old);
    assert.equal(bar.dataset.readState,'active');
    await t.h.answer(0,payload('initial'));await t.flush();
    async function navigate(next,at){
        t.emit('yt-navigate-start');
        if(next)target=next;
        t.show(next);
        t.emit('yt-page-data-updated');t.emit('yt-navigate-finish');
        t.h.advanceClock(at);await t.flush();
    }
    await navigate('BBBBBBBBBBB',1200);
    assert.equal(t.messages('D_SOURCE_ADMITTED').length,2);
    assert.equal(ui.bar(),bar);assert.equal(bar.dataset.enabled,'false');
    old.setIndicator('stopped');old.setEnabled(true);old.detach();
    assert.equal(bar.dataset.readState,'active');assert.equal(bar.dataset.enabled,'false');
    await t.h.answer(1,payload('successor'));await t.flush();
    await navigate(null,2400);
    assert.equal(ui.bar(),null);
    press(button);assert.equal(ui.stats().writes,0);
    await navigate('target',3600);
    assert.equal(t.messages('D_SOURCE_ADMITTED').length,3);
    assert.equal(ui.bar(),bar);assert.equal(ui.stats().adds,1);assert.equal(ui.stats().listeners,1);
    assert.equal(bar.dataset.enabled,'false');
    assert.equal(counts(t).animations,0);
    t.emit('pagehide');await t.flush();
    assert.equal(ui.bar(),null);
    return {totals:counts(t),ui:ui.stats()};
}

async function verify(built,adapter,reference) {
    const shell=adapter.exports(built), h1=adapter.exports(reference);
    const {interruption}=require('./d10-b0-fixture.cjs');
    const regressions={};
    for(const kind of ['ad','seek']){
        const candidate=await interruption(shell,kind,'idle');
        const baseline=await interruption(h1,kind,'idle');
        assert.deepEqual(candidate,baseline);
        regressions[kind]="H1_MATCH";
    }
    const unknown=await crossTarget(shell,'unknown',true);
    assert.deepEqual(unknown,await crossTarget(h1,'unknown',true));
    assert.equal(unknown.classification,'GENUINE_UNKNOWN');
    regressions.unknown=unknown.classification;
    const wakes={};
    for(const kind of ["none","own","external","mixed","unknown","secondary"])wakes[kind]=await mutation(shell,kind);
    return {regressions,wakes,turnover:await turnover(shell),detached:await detachedConditions(shell),replay:await stableReplay(shell,true),
        replaySPA:await crossTarget(shell,"lag",true,null,{fromReplay:true,toReplay:true}),
        liveSPA:await crossTarget(shell,"lagLive",true),on:await display(shell,false),off:await display(shell,true),
        liveInitialOff:await display(shell,true,false),independence:await independence(shell)};
}
module.exports = {verify};
