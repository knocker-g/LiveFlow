'use strict';
require('./settings-core.js');require('./overlay-core.js');require('./scheduler-foundations.js');require('./normal-overlap-policy.js');require('./geometry-adapter.js');require('./scheduler-runtime.js');require('./phase5-tuning.js');require('./opportunity-aware-density.js');
const {startContent, createManagementUI} = require('./youtube-chat.js');
require('./content-controller.js').startLiveFlow({api: globalThis.chrome, realm: globalThis, startContent, createManagementUI,
    createBridge: require('./production-content.js').createProductionBridge});
