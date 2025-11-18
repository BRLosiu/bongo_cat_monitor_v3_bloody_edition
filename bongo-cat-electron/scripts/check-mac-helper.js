const fs = require('fs');
const path = require('path');

function main() {
  const root = path.join(__dirname, '..');
  const helperPath = path.join(root, 'node_modules', 'node-global-key-listener', 'bin', 'MacKeyServer');

  try {
    const stats = fs.statSync(helperPath);
    if (!stats.isFile()) {
      throw new Error('MacKeyServer is not a file');
    }
    console.log('[mac-helper-check] MacKeyServer found.');
  } catch (error) {
    const messageLines = [
      '[mac-helper-check] MacKeyServer helper is missing.',
      'Run `npm run compile-mac` on macOS before packaging the mac build.',
      'Set BONGO_CAT_STRICT_MAC_HELPER=1 to fail this check (used by CI).'
    ];

    messageLines.forEach((line) => console.warn(line));

    if (process.env.BONGO_CAT_STRICT_MAC_HELPER === '1') {
      process.exitCode = 1;
    }
  }
}

main();

