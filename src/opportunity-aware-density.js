(function (global) {
    const commonJS = typeof module !== 'undefined' && module.exports;
    const foundations = commonJS ? require('./scheduler-foundations.js') : global.LiveFlowSchedulerFoundations;
    const overlap = commonJS ? require('./normal-overlap-policy.js') : global.LiveFlowNormalOverlapPolicy;
    const core = commonJS ? require('./overlay-core.js') : global.LiveFlowOverlayCore;
    const intersects = (a, b) => a.y < b.y + b.height && b.y < a.y + a.height;

    // Reorder only; the Runtime and Renderer still own launch safety/currentness.
    function select({ candidates, active, density, config, activeLimit = core.DANMAKU_MAX_ACTIVE_COMMENTS }) {
        if (candidates.length > core.DANMAKU_MAX_LANES * 2 ||
            candidates.some(c => c.rectangle.semanticClass !== 'NORMAL' || !Number.isFinite(c.rectangle.y))) return { candidates };
        const upperFirst = candidates.slice().sort((left, right) => left.rectangle.y - right.rectangle.y);
        if (!['DENSE', 'MAX_READABLE'].includes(density) || active.length > activeLimit ||
            !config.normalOverlapPolicy) return { candidates: upperFirst };
        const allowance = config.collisionAllowances[foundations.getDensityVisualPolicy(density).collisionAllowanceClass];
        const proofs = upperFirst.map(candidate => ({ candidate,
            result: overlap.prove(candidate.rectangle, active, allowance, config.normalOverlapPolicy) }));
        const safeBase = proofs.filter(p => p.result.safe && !p.candidate.interleaved);
        const safeHalf = proofs.filter(p => p.result.safe && p.candidate.interleaved);
        const cost = candidate => safeBase.filter(p => intersects(candidate.rectangle, p.candidate.rectangle)).length;
        const base = safeBase[0]?.candidate;
        const eligible = new Set((base ? safeHalf.filter(p => cost(p.candidate) <= cost(base)) : safeHalf).map(p => p.candidate));
        // Apply vertical preference within the existing rescue eligibility. Keep deferred half-steps as a fallback.
        const preferred = upperFirst.filter(c => !c.interleaved || eligible.has(c));
        const deferred = upperFirst.filter(c => c.interleaved && !eligible.has(c));
        return { candidates: [...preferred, ...deferred] };
    }

    const api = Object.freeze({ select });
    if (commonJS) module.exports = api;
    global.LiveFlowOpportunityAwareDensity = api;
})(typeof window !== 'undefined' ? window : globalThis);
