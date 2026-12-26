// Prints the tab definitions as JSON, for building the workbook outside Apps Script.
require.extensions['.gs'] = require.extensions['.js'];
const Spec = require('../apps-script/Sheet.gs'), Core = require('../public/core.js');
process.stdout.write(JSON.stringify({ tabs: Spec.TABS, exp: Spec.EXP, types: Core.TYPES.concat(Core.OFFICE_TYPES) }));
