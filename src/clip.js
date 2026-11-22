'use strict';
// Copying a password on a Mac: it's marked "concealed", so clipboard
// managers (magpie included) don't keep it, and it's wiped from the clipboard
// after a while, unless you've copied something else since.
//
// The password goes to the little helper program through its input, never as
// a command argument (which other programs could see).

const { spawn } = require('child_process');

const SCRIPT = String.raw`
ObjC.import('AppKit');
function run(argv) {
  var secs = Number(argv[0]) || 30;
  var data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  var text = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding);
  var pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  pb.setStringForType(text, 'public.utf8-plain-text');
  pb.setStringForType($(''), 'org.nspasteboard.ConcealedType');
  var mine = pb.changeCount;
  if (secs > 0) {
    delay(secs);
    if (pb.changeCount === mine) pb.clearContents;
  }
  return 'ok';
}
`;

/** Copy (Mac): resolves true once it's on the clipboard. Elsewhere resolves false (the page copies instead). */
function copy(text, { clearAfter = 30 } = {}) {
  if (process.platform !== 'darwin' || process.env.LOCKET_NO_CLIP) return Promise.resolve(false);
  return new Promise((resolve) => {
    const child = spawn('osascript', ['-l', 'JavaScript', '-e', SCRIPT, String(clearAfter)], { stdio: ['pipe', 'ignore', 'ignore'], detached: true });
    child.on('error', () => resolve(false));
    child.stdin.end(String(text), () => setTimeout(() => resolve(true), 250));
    child.unref();
  });
}

module.exports = { copy };
