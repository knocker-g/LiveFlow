
'use strict';
const {createManagementUI} = require('./d10-r4-ui-a2-r-controller.cjs');

function section(source, first, next) {
    const start = source.indexOf(first), end = source.indexOf(next, start + first.length);
    if (start < 0 || end < 0) throw Error('UI-A2-R section: ' + first);
    return source.slice(start, end);
}

function apply(edit, read) {
    const original = read('src/youtube-chat.js').replaceAll('\r\n', '\n');
    const constants = section(original, '    const MANAGEMENT_BAR_ID', '    // Structural integration placeholders')
        .split('\n').filter(line => !line.includes('STORAGE_KEY')).join('\n');
    const style = section(original, '    function ensureManagementStyle()', '    function updateManagementBar()')
        .replace('(document.head || document.documentElement).appendChild(style);',
            'styleNode = style;\n        const parent = document.head || document.documentElement;\n        write(parent, style, true, () => parent.appendChild(style));');
    const markup = section(original, "        const bar = document.createElement('div');", "        devLife?.diagnose?.('BAR','STARTED'")
        .replace("toggle.addEventListener('click', () => applyDisplayAction({ type: 'set-user-enabled', value: !userEnabled }));",
            "toggle.addEventListener('click', onClick);")
        .replace("        toggle.append(statusIcon, toggleLabel);",
            "        const label = document.createTextNode('');\n        toggleLabel.append(label);\n        toggle.append(statusIcon, toggleLabel);");
    const ui = createManagementUI.toString().replace('/* CONSTANTS */', () => constants)
        .replace('/* STYLE */', () => style).replace('/* MARKUP */', () => markup);
    edit('youtube-chat', [
        ['module.exports = Object.freeze({ createRenderer, createContentHandoff, startContent });',
            'module.exports = Object.freeze({ createRenderer, createContentHandoff, startContent, createManagementUI });'],
        ['    function startContent(cutover = null) {', ui + '\n    function startContent(cutover = null) {'],
        ['    const devLife=cutover?.devLife;', '    const devLife=cutover?.devLife;\n    const managementUI = cutover?.managementUI;\n    let sharedBar = null;'],
        ['    let userEnabled = true;', '    let userEnabled = managementUI?.enabled() ?? true;'],
        ['            persistDisplayDefault(userEnabled);', '            if (!managementUI) persistDisplayDefault(userEnabled);'],
        ['        privateBridge?.synchronize();\n        return transition;',
            '        if (managementUI) sharedBar?.setEnabled(userEnabled);\n        if (!managementUI || action?.type !== "set-user-enabled") privateBridge?.synchronize();\n        return transition;'],
        ['    function cleanupManagementBar() {\n        managementBar?.remove();',
            '    function cleanupManagementBar() {\n        if (managementUI) return;\n        managementBar?.remove();'],
        ['    function attachManagementBar() {\n        const media',
            '    function attachManagementBar() {\n        if (managementUI) { managementUI.schedule(); return true; }\n        const media'],
        ['        readIndicatorState = state;\n        updateManagementBar();',
            '        readIndicatorState = state;\n        if (managementUI) sharedBar?.setIndicator(state);\n        else updateManagementBar();'],
        ['    initializePersistentSettings().then(() => {', [
            '    const settingsReady = managementUI ? managementUI.ready().then(() => {',
            '        if (!devLive) return;',
            '        sharedBar = managementUI.bind({',
            '           current: () => devLive && cutover.managementCurrent(),',
            '           onDisplay: value => applyDisplayAction({type:"set-user-enabled", value}),',
            '           onSettings: value => applyPersistentSettings(value)',
            '        });',
            '        if (!sharedBar) return;',
            '        userEnabled = managementUI.enabled();',
            '        persistentSettingsReady = true;',
            '    }) : initializePersistentSettings();',
            '    settingsReady.then(() => {'
        ].join('\n')],
        ['devLive=false;for(const f of devListeners)', 'devLive=false;sharedBar?.detach();for(const f of devListeners)']
    ]);
    edit('production-entry', [
        ["startContent:require('./youtube-chat.js').startContent,",
            "startContent:require('./youtube-chat.js').startContent,createManagementUI:require('./youtube-chat.js').createManagementUI,"]
    ]);
    edit('production-content', [['        if (!hooks.enabled()) return;', '        if (!successor && !hooks.enabled()) return;']]);
    edit('dev-d-client', [
        ['realm,startContent,createBridge,b2=', 'realm,startContent,createManagementUI,createBridge,b2='],
        [' let opportunity=0, budgetOpportunity={};', [
            ' let opportunity=0, budgetOpportunity={};',
            ' let observer=null, mutationWakePending=false;',
            ' function ownedWrite(parent,node,adds,effect) {',
            '    if(typeof observer?.takeRecords!=="function")return effect();',
            '    const before=observer.takeRecords();',
            '    let completed=false;',
            '    try{const result=effect();completed=true;return result;}',
            '    finally{',
            '      const after=observer.takeRecords(), only=after.length===1&&after[0];',
            '      const owned=completed&&only?.type==="childList"&&only.target===parent&&',
            '       only.addedNodes.length===(adds?1:0)&&only.removedNodes.length===(adds?0:1)&&',
            '       (adds?only.addedNodes[0]:only.removedNodes[0])===node;',
            '      if((before.length||after.length&&!owned)&&!mutationWakePending){',
            '       mutationWakePending=true;',
            '       realm.queueMicrotask(()=>{mutationWakePending=false;if(!stopped)sourceWake();});',
            '      }',
            '    }',
            ' }',
            ' const managementUI=createManagementUI({realm,api,write:ownedWrite,',
            '   validRoute:()=>realm.document===document&&!!authority.observeTarget(realm)});'
        ].join('\n')],
        [' function sourceWake(type,event){', ' function sourceWake(type,event){\n    managementUI.schedule();'],
        ["if(current){current.ownerPort?.observeLiveNavigation?.();current.bridge?.noteDObservation(current.observation());}",
            'if(current){current.ownerPort?.observeLiveNavigation?.();const observation=current.observation();if(observation==="INVALID")managementUI.invalidate();current.bridge?.noteDObservation(observation);}'],
        [' const records=new WeakMap(),listeners=[];let observer=null;', ' const records=new WeakMap(),listeners=[];'],
        ['stopped=true;reconciler?.dispose();', 'stopped=true;managementUI.dispose();reconciler?.dispose();'],
        ["if(kind==='DISCONNECTED'){current?.ownerPort", "if(kind==='DISCONNECTED'){managementUI.invalidate();current?.ownerPort"],
        ['retirement:c=>records.get(c)?.coordinator,', 'retirement:c=>{managementUI.invalidate();return records.get(c)?.coordinator;},'],
        ['  startContent({createBridge(){', [
            '  startContent({managementUI,managementCurrent:()=>!stopped&&current===record&&',
            '    channel===ownerChannel&&!ownerChannel.closed&&record.ownerPort?.readLifetime().phase!=="TERMINAL",',
            '    createBridge(){'
        ].join('\n')],
        [" report('CONTENT_START','PASS');", " managementUI.schedule();\n report('CONTENT_START','PASS');"]
    ]);
}

module.exports = {apply};
