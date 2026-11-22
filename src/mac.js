'use strict';
// locket on a Mac: ready at login, an armadillo in the menu bar that opens the
// side panel (or ⌃⌥L), and a "locket" app for Spotlight. No administrator.

const path = require('path');
const { home } = require('./vault');
const Bastion = require('./armadillo');
const Mac = require('./macos')({ app: 'locket', label: 'dev.dpatel7.locket', home });

const SCRIPT = path.join(__dirname, '..', 'bin', 'locket.js');
const panel = require('./panel')({
  app: 'locket', home, title: 'locket', width: 380, height: 620, tooltip: 'locket: your passwords',
  icon: { grid: Bastion.MINI, ink: Bastion.INK },
});

function setUp(version, combo = '^~l') {
  const icon = path.join(__dirname, '..', 'assets', 'locket.icns');
  Mac.makeApp({ name: 'locket', id: 'dev.dpatel7.locket.app', args: ['app'], icon, script: SCRIPT, version });
  const r = Mac.startAgent({ args: ['serve'], script: SCRIPT });
  const p = panel.setUp({ combo });
  return { ...r, panel: p };
}

function tearDown() {
  panel.tearDown();
  Mac.stopAgent();
  Mac.removeApp('locket');
}

module.exports = { ...Mac, panel, setUp, tearDown, SCRIPT };
