'use strict';

// Dedicated build-time entry. The normal worker-entry never imports this file.
const { installWorker } = require('./production-worker.js');
const { createWorkerRecorder } = require('./dev-worker-diagnostic.js');
const diagnostic = createWorkerRecorder(globalThis.console);
diagnostic.record('W_ENTRY_ENTER');
installWorker(globalThis.chrome, diagnostic);
