// Build step (not shipped): leaves out the WebGPU shader compiler, about 27 MB. The app draws with WebGL and canvas only.
const fs = require('fs'), path = require('path');
exports.default = async ({ appOutDir }) => { for (const f of ['dxcompiler.dll', 'dxil.dll']) fs.rmSync(path.join(appOutDir, f), { force: true }); };
