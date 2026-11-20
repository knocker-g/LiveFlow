'use strict';
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const manifest = JSON.parse(fs.readFileSync('manifest.json'));
function compile(filename, text, replacements = {}) {
    const m = new Module(filename, module); m.filename = filename;
    m.paths = Module._nodeModulePaths(path.dirname(filename));
    const ordinary = m.require.bind(m);
    m.require = id => Object.hasOwn(replacements, id) ? replacements[id] : ordinary(id);
    m._compile(text, filename); return m.exports;
}
const ownerPath = path.resolve('src/acquisition-owner.js');
const candidateOwner = require('../../src/acquisition-owner.js');

function fixture(options = {}) {
    const candidate = process.env.N2_BASELINE !== 'original';
    let owner, ownerPort, link, afterCommand = null, auditHook = null, lastCommand = null;
    let expectedAuditError = null, auditExceptionSeen = false;
    const callbackErrors = [], commands = [], disconnects = [], events = [];
    const counts = { closeRequests: 0, receiverDisconnects: 0, commands: 0, bootstrapPosts: 0 };
    let holdCommands = options.holdCommands === true, notificationThrows = false;
    const actualOwner = candidateOwner;
    const contentPath = path.resolve('src/production-content.js');
    const content = compile(contentPath, fs.readFileSync(contentPath, 'utf8'), {
        './owner-terminal-link.js': { createOwnerTerminalLink(input) { link = require('../../src/owner-terminal-link.js').createOwnerTerminalLink(input); return link; } },
        './acquisition-owner.js': { createLiveAcquisitionOwner(config) {
            const connect = config.provenance.connect, audit = config.provenance.onParserAudit;
            owner = actualOwner.createLiveAcquisitionOwner({ ...config, terminalNotice: options.transformNotice ? options.transformNotice(config.terminalNotice) : config.terminalNotice, provenance: { ...config.provenance,
                connect(value) { ownerPort = value; options.constructHook?.(); return connect(value); },
                onParserAudit(...args) {
                    if (auditHook) {
                        try { auditHook(); } catch (error) {
                            if (error === expectedAuditError) auditExceptionSeen = true; else callbackErrors.push(error);
                            throw error;
                        }
                    }
                    return audit(...args);
                }
            } });
            return owner;
        } }
    });
    const fixturePath = path.resolve('test/fixtures/production-integration.js');
    const integration = compile(fixturePath, fs.readFileSync(fixturePath, 'utf8'), { '../../src/production-content': content });
    const h = integration.fixture(manifest, { mode: 'live', deferredInjection: true, ...options });
    // Native peer delivery is separately driven. No claim of Host timing.
    h.clientPort.disconnect = () => {
        counts.closeRequests++; events.push('CONTENT_CLOSE_REQUEST');
        if (process.env.N2_ORACLE_FAULT === 'assertion') {
            try { require('node:assert/strict').fail('DELIBERATE_N2_CALLBACK_FAILURE'); }
            catch (error) { callbackErrors.push(error); throw error; }
        }
        if (notificationThrows) { counts.notificationFailed = true; throw Error('FIXTURE_DISCONNECT_THROW'); }
        disconnects.push(() => { counts.receiverDisconnects++; events.push('RECEIVER_DISCONNECT'); h.workerPort.disconnect(); });
    };
    const add = h.workerPort.onMessage.addListener.bind(h.workerPort.onMessage);
    h.workerPort.onMessage.addListener = fn => add(message => {
        lastCommand = () => fn(message);
        const deliver = () => {
            counts.commands++; events.push('WORKER_COMMAND'); fn(message);
            try { if (afterCommand) afterCommand(); if (process.env.N2_ORACLE_FAULT === 'callback') require('node:assert/strict').fail('DELIBERATE_N2_CALLBACK_FAILURE'); } catch (error) { callbackErrors.push(error); }
        };
        if (holdCommands) commands.push(deliver); else deliver();
    });
    const post = h.workerPort.postMessage.bind(h.workerPort);
    h.workerPort.postMessage = value => { if (value.kind !== 'ROUTE') counts.bootstrapPosts++; return post(value); };
    const execute = h.api.scripting.executeScript.bind(h.api.scripting);
    h.api.scripting.executeScript = args => { events.push('INJECTION_ENTRY'); return execute(args); };
    function deliverDisconnect() { const next = disconnects.shift(); if (next) next(); return Boolean(next); }
    function deliverCommands() { holdCommands = false; let steps = 0; while (commands.length) {
        if (++steps > 10) throw Error('UNBOUNDED_COMMANDS'); commands.shift()();
    } }
    return { h, candidate, counts, events, callbackErrors,
        get owner() { return owner; }, get link() { return link; },
        get source() { return ownerPort.readLifetime().owner; },
        get activities() { return ownerPort.localReadActivities; },
        set afterCommand(value) { afterCommand = value; }, set auditHook(value) { auditHook = value; },
        set expectedAuditError(value) { expectedAuditError = value; },
        get auditExceptionSeen() { return auditExceptionSeen; },
        set notificationThrows(value) { notificationThrows = value; },
        deliverDisconnect, deliverCommands,
        duplicateOriginalCommand() { if (!lastCommand) throw Error('NO_ORIGINAL_COMMAND'); lastCommand(); },
        dropDisconnect() { disconnects.length = 0; },
        nativePeerLoss() { counts.receiverDisconnects++; events.push('NATIVE_LOSS_MODEL'); h.workerPort.disconnect(); },
        snapshot() { const status = owner?.status(); return { ...counts, injection: h.injections.length,
            reads: h.requests.length, connections: h.connections, phase: status?.phase || 'NONE',
            bootstrap: status?.bootstrap || 'NONE', permit: status?.permit || 'NONE',
            activeIndicators: h.indicators.filter(value => value === 'active').length,
            link: link ? { captured: true } : null, events: events.slice() }; }
    };
}
module.exports = { fixture, candidateOwner };
