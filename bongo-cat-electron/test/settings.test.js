const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

// electron-store only adds the Electron folder on top of conf
const Conf = require('conf');
const load = Module._load;
Module._load = function (request, ...rest) {
    return request === 'electron-store' ? Conf : load.call(this, request, ...rest);
};
const SettingsManager = require('../src/settings');

function openWith(t, fileContent) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'bongo-settings-'));
    t.after(() => fs.rmSync(cwd, { recursive: true }));
    class TempConf extends Conf {
        constructor(options) {
            const { name, ...rest } = options;
            super({ ...rest, configName: name, cwd, projectName: 'bongo-test' });
        }
    }
    if (fileContent) fs.writeFileSync(path.join(cwd, 'bongo-cat-settings-v2.json'), JSON.stringify(fileContent));
    const open = () => new SettingsManager(TempConf);
    return { open, settings: open() };
}

test('a fresh install changes nothing on the cat', (t) => {
    const { open, settings } = openWith(t);
    assert.deepEqual(settings.getDisplaySettings(), {});
    assert.deepEqual(open().getDisplaySettings(), {});
});

test('keeps what the previous version saved', (t) => {
    const { settings } = openWith(t, { autoConnect: false, lastUsedPort: 'COM24', displayBrightness: 60, autoDimTimeout: 0 });
    assert.deepEqual(settings.getDisplaySettings(), { brightness: 60, autoDimTimeout: 0 });
    assert.deepEqual(settings.getRememberedDevice(), { path: 'COM24' });
});

test('remembers saved values after a restart, also when they equal the defaults', (t) => {
    const { open, settings } = openWith(t);
    settings.saveDisplaySettings({ brightness: 100, autoDimTimeout: 5, showWpm: false, selectedStats: [] });
    settings.saveDisplaySettings({ timeFormat: '24' });
    assert.deepEqual(open().getDisplaySettings(),
        { showWpm: false, timeFormat: '24', brightness: 100, autoDimTimeout: 5, selectedStats: [] });
});

test('remembers the device, but not its identity once an older version picked another port', (t) => {
    const { open, settings } = openWith(t);
    const device = { path: 'COM4', vendorId: '1A86', productId: '7523', serialNumber: 'x' };
    settings.saveRememberedDevice(device);
    assert.deepEqual(open().getRememberedDevice(), device);
    settings.set('lastUsedPort', 'COM9');
    assert.deepEqual(open().getRememberedDevice(), { path: 'COM9' });
});

test('a fur or an outfit that the app no longer offers falls back to the plain cat', (t) => {
    for (const [saved, shown] of [
        [{ skin: 'dragon', element: 'extra:korona' }, { skin: 'stock', element: '' }],
        [{ skin: 'demon', element: 'extra:astronauta' }, { skin: 'demon', element: '' }],
        [{ skin: 'demon', element: 'extra:pirat' }, { skin: 'demon', element: 'extra:pirat' }],
        [{ skin: 'stock', element: 'extra:okulary' }, { skin: 'stock', element: 'extra:okulary' }],
        [{ skin: 'orange', element: 'wizard' }, { skin: 'stock', element: 'wizard' }],
        [{ skin: 'demon', element: 'custom:abc' }, { skin: 'demon', element: 'custom:abc' }],
        [{ skin: 'siamese', element: '' }, { skin: 'siamese', element: '' }]
    ]) {
        const { settings } = openWith(t, { appearance: { ...saved, rememberOnStartup: true } });
        const { skin, element } = settings.getAppearance();
        assert.deepEqual({ skin, element }, shown, JSON.stringify(saved));
    }
});

test('remembers the chosen pet, and takes an unknown one for the cat', (t) => {
    const { open, settings } = openWith(t);
    assert.equal(settings.getAppearance().pet, '');
    settings.setAppearance({ pet: 'los' });
    assert.equal(open().getAppearance().pet, 'los');
    assert.equal(open().getAppearance().skin, 'stock');
    const { settings: odd } = openWith(t, { appearance: { skin: 'demon', element: 'wizard', pet: 'unicorn', rememberOnStartup: true } });
    assert.deepEqual({ ...odd.getAppearance() }, { skin: 'demon', element: 'wizard', pet: '', petColor: '', rememberOnStartup: true });
});

test('remembers the dragon\'s colour, also while the moose is shown, and drops a colour that does not exist', (t) => {
    const { open, settings } = openWith(t);
    assert.equal(settings.getAppearance().petColor, '');
    settings.setAppearance({ pet: 'smoczek', petColor: 'lodowy' });
    assert.deepEqual([open().getAppearance().pet, open().getAppearance().petColor], ['smoczek', 'lodowy']);
    open().setAppearance({ pet: 'los' });
    assert.deepEqual([open().getAppearance().pet, open().getAppearance().petColor], ['los', 'lodowy']);
    open().setAppearance({ petColor: '' });
    assert.equal(open().getAppearance().petColor, '');
    const { settings: odd } = openWith(t, { appearance: { skin: 'stock', element: '', pet: 'smoczek', petColor: 'teczowy', rememberOnStartup: true } });
    assert.equal(odd.getAppearance().petColor, '');
});
