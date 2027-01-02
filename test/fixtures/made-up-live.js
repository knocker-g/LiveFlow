'use strict';
// A made-up live: four comments in a second, read each 5 s, 2 s after they were sent. The picture is looked at each quarter of a second.
const { createLiveView } = require('../../src/live-sync.js');
const { createPinMemory } = require('../../src/pinned-message.js');

// place: where the picture is. base + t: where the head is. reading, run, ad, on: what goes on now. sign: the player shows its sign for the head.
function live({ rate = 4, place = 1000, base = 1000 } = {}) {
    const timers = [], memory = createPinMemory();
    memory.of('v');
    const v = { t: 0, place, base, run: true, reading: true, ad: false, on: true, speed: 1, sign: false, shown: [], now: [], sent: 0, extra: [], events: [], first: true, late: false, states: [], withdrawn: 0, memory };
    v.view = createLiveView({ wall: () => v.t, active: () => v.on, picture: () => v.ad ? 'AD' : v.run ? { place: v.place, atHead: v.sign } : null,
        show: list => { for (const one of list) { v.view.drawn(one); v.shown.push({ n: Number(one.id.slice(1)), late: v.place - v.base - Number(one.timestampUsec) / 1e6, t: v.t, author: one.authorExternalChannelId }); } },
        withdraw: () => { v.withdrawn++; }, changed: state => v.states.push(state),
        later: (run, ms) => timers.push({ run, at: v.t + ms / 1000 }) && timers.at(-1), cancel: timer => { timers.splice(timers.indexOf(timer), 1); } });
    v.post = n => ({ id: 'c' + n, authorExternalChannelId: 'a' + n % 7, timestampUsec: String(n / rate * 1e6), message: 'm' });
    v.answer = (more = {}) => {
        const messages = [];
        for (; v.sent < (v.t - 2) * rate; v.sent++) messages.push(v.post(v.sent));
        messages.push(...v.extra.splice(0));
        const events = v.events.splice(0);
        memory.turn(Math.max(0, ...messages.map(one => Number(one.timestampUsec))));
        for (const event of events) if (event.type === 'DELETE') memory.remove(event.item); else memory.removeAuthor(event.author, event.stamp);
        v.view.came({ mode: 'live', first: v.first, late: v.late, due: 5000, events, ...more }, messages, events.length ? memory.took : null, memory.refused);
        v.first = v.late = false;
        // What the display is given at the head, as it asks for it.
        if (v.run && !v.ad && v.on && v.view.state() === 'HEAD') for (const one of messages) if (!memory.refused(one)) { v.view.drawn(one); v.now.push({ n: Number(one.id.slice(1)), t: v.t, late: v.place - v.base - Number(one.timestampUsec) / 1e6 }); }
    };
    v.go = seconds => {
        for (let i = 0; i < seconds * 4; i++) {
            v.t += 0.25;
            for (const timer of [...timers]) if (timer.at <= v.t && timers.includes(timer)) { timers.splice(timers.indexOf(timer), 1); timer.run(); }
            if (v.run && !v.ad) v.place = Math.min(v.place + 0.25 * v.speed, v.base + v.t);
            if (v.reading && v.t % 5 === 0) v.answer();
            v.view.look();
        }
        return v;
    };
    v.seek = to => { v.view.jump(); v.place = to; v.view.look(); return v; };
    v.head = () => v.base + v.t;
    v.state = () => v.view.state();
    v.take = () => { const all = [...v.now.splice(0), ...v.shown.splice(0)]; return all; };
    return v;
}
module.exports = { live };
