'use strict';
require('./read-authority-worker.js').installPersistentDataWorker(globalThis.chrome,{indexedDB:globalThis.indexedDB,workerGlobal:globalThis});
require('./image-budget.js').installImageBudget(globalThis.chrome,{inspectSender:require('./read-authority-worker.js').inspectSender});
