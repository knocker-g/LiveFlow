'use strict';
require('./read-authority-worker.js').installPersistentDataWorker(globalThis.chrome,{report:require('./worker-status-log.js').createD1Console(globalThis,'WORKER'),indexedDB:globalThis.indexedDB,workerGlobal:globalThis});
require('./image-budget.js').installImageBudget(globalThis.chrome,{inspectSender:require('./read-authority-worker.js').inspectSender});
