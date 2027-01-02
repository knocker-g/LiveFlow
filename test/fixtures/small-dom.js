'use strict';
// A few nodes for the bar and the popup. It models only what those two use.
function createDocument() {
    class Node {
        constructor(tag) {
            this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attributes = {}; this.listeners = {};
            this.dataset = {}; this.style = {}; this.hidden = false; this.disabled = false; this.checked = false; this.value = ''; this.ownerDocument = document;
        }
        get parentElement() { return this.parentNode; }
        get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === document.documentElement; }
        get nextSibling() { const list = this.parentNode?.childNodes ?? []; return list[list.indexOf(this) + 1] ?? null; }
        get textContent() { return this.childNodes.map(n => n.data ?? n.textContent).join(''); }
        set textContent(value) { this.childNodes = value === '' ? [] : [text(value)]; }
        setAttribute(name, value) { this.attributes[name] = String(value); }
        getAttribute(name) { return this.attributes[name] ?? null; }
        append(...nodes) { for (const node of nodes) this.insertBefore(node, null); }
        appendChild(node) { this.insertBefore(node, null); return node; }
        insertBefore(node, before) {
            if (node.parentNode) node.parentNode.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
            this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
            node.parentNode = this; return node;
        }
        removeChild(node) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
        contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
        addEventListener(type, run) { (this.listeners[type] ??= []).push(run); }
        focus() { document.activeElement = this; }
        querySelectorAll(selector) { return find(this, selector); }
        // The answer of the last listener, so that a test can wait for it.
        fire(type, event = {}) { let out; for (const run of this.listeners[type] ?? []) out = run({ isTrusted: true, currentTarget: this, target: this, type, ...event }); return out; }
    }
    const text = data => ({ data: String(data), parentNode: null, childNodes: [] });
    const all = node => [node, ...node.childNodes.filter(n => n.tagName).flatMap(all)];
    const fits = (node, s) => s.startsWith('#') ? node.id === s.slice(1) : s === '[data-i18n]' ? !!node.dataset.i18n : node.tagName === s.toUpperCase();
    const find = (from, selector) => all(from).slice(1).filter(node => fits(node, selector));
    const document = { activeElement: null, createElement: tag => new Node(tag), createElementNS: (_space, tag) => new Node(tag), createTextNode: text, hidden: false };
    document.documentElement = new Node('html');
    document.head = document.documentElement.appendChild(new Node('head'));
    document.body = document.documentElement.appendChild(new Node('body'));
    document.querySelectorAll = selector => find(document.documentElement, selector);
    document.getElementById = id => all(document.documentElement).find(node => node.id === id) ?? null;
    return document;
}
module.exports = { createDocument };
