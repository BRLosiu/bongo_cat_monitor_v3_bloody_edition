# Tries cat_flasher.py on a pretend cat (sim.py). Run: python -m unittest test_cat_flasher   (in this folder)
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
PARTS = os.path.join(HERE, 'parts')


def read(path):
    with open(path, 'rb') as file:
        return file.read()


BOOTLOADER, TABLE, OTADATA = (read(os.path.join(PARTS, name)) for name in ('bootloader.bin', 'partitions.bin', 'otadata.bin'))
MEMORY = 0x400000


def entry(name, kind, subtype, start, length):
    return b'\xaa\x50' + bytes([kind, subtype]) + start.to_bytes(4, 'little') + length.to_bytes(4, 'little') + name.encode().ljust(16, b'\0') + bytes(4)


# The division a cat leaves the factory with: two programs of 1.25 MB each
FACTORY_TABLE = (entry('nvs', 1, 2, 0x9000, 0x5000) + entry('otadata', 1, 0, 0xE000, 0x2000) + entry('app0', 0, 16, 0x10000, 0x140000)
                 + entry('app1', 0, 17, 0x150000, 0x140000) + entry('spiffs', 1, 130, 0x290000, 0x160000) + entry('coredump', 1, 3, 0x3F0000, 0x10000))


def program(seed, length):
    out = bytearray(b'\xe9')
    block = hashlib.sha256(seed.encode()).digest()
    while len(out) < length:
        block = hashlib.sha256(block).digest()
        out += block
    return bytes(out[:length])


def memory(table, bootloader, app, nvs=b'settings'):
    image = bytearray(b'\xff' * MEMORY)
    image[0x1000:0x1000 + len(bootloader)] = bootloader
    image[0x8000:0x8000 + len(table)] = table
    image[0x9000:0x9000 + len(nvs)] = nvs
    image[0xE000:0xE020] = b'\x02' + bytes(31)  # says "start the second program"
    image[0x10000:0x10000 + len(app)] = app
    return bytes(image)


class Flasher(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path = lambda name: os.path.join(self.folder.name, name)
        self.new = program('new', 2_193_008)
        with open(self.path('program.bin'), 'wb') as file:
            file.write(self.new)

    def run_flasher(self, image, *extra, prepare=False, ask=None, program_file=None, **scenario):
        with open(self.path('cat.bin'), 'wb') as file:
            file.write(image)
        with open(self.path('scenario.json'), 'w') as file:
            json.dump({'image': self.path('cat.bin'), **scenario}, file)
        command = [sys.executable, os.path.join(HERE, 'sim.py'), self.path('scenario.json'), '--port', 'COM7', '--program', program_file or self.path('program.bin'),
                   '--backup', self.path('backup.bin'), '--log', self.path('log.txt'), '--wait', '0.2', *extra]
        if prepare or ask is not None:
            command += ['--prepare' if prepare else '--ask-prepare', '--bootloader', os.path.join(PARTS, 'bootloader.bin'), '--partitions', os.path.join(PARTS, 'partitions.bin'),
                        '--otadata', os.path.join(PARTS, 'otadata.bin'), '--full-backup', self.path('whole.bin')]
        done = subprocess.run(command, capture_output=True, text=True, timeout=120, input=ask or '')
        self.lines = done.stdout.split()
        self.said = done.stdout.strip().splitlines()
        self.after = read(self.path('cat.bin'))
        with open(self.path('cat.bin.events.json')) as file:
            self.events = json.load(file)
        return done.returncode

    def test_a_cat_with_the_new_division_gets_only_the_program(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before), 0, self.said)
        self.assertEqual(self.said[-1], 'RESULT ok')
        self.assertEqual(self.said[:2], ['STATE connecting', 'STATE connected'])
        self.assertIn('STATE backup 34 34', self.said)
        self.assertIn('STATE write 34 34', self.said)
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)
        self.assertEqual(self.after[:0x10000], before[:0x10000])  # the start-up part, the division, the settings: untouched
        self.assertEqual(read(self.path('backup.bin')), before[0x10000:0x10000 + len(self.new) + (-len(self.new) % 64)])
        self.assertFalse(os.path.exists(self.path('whole.bin')))
        self.assertEqual(self.events['reset'], 'hard-reset')
        self.assertTrue(all(address >= 0x10000 for address, _length in self.events['writes']))

    def test_the_same_program_again_writes_nothing(self):
        before = memory(TABLE, BOOTLOADER, self.new)
        self.assertEqual(self.run_flasher(before), 0, self.said)
        self.assertEqual(self.events['writes'], [])
        self.assertEqual(self.events['erased'], [])
        self.assertEqual(self.after, before)

    def test_unfinished_bits_are_programmed_again_until_everything_matches(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, flaky=True), 0, self.said)
        self.assertEqual(self.said[-1], 'RESULT ok')
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)
        self.assertGreater(self.events['pieces'], 30)

    def test_a_board_that_loses_bytes_at_the_fast_speed_is_written_at_a_low_one(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, loses_above=115200), 0, self.said)
        self.assertEqual(self.said[-1], 'RESULT ok')
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)
        self.assertEqual(self.events['speeds'], [460800, 115200])
        # Only the first block went out fast; it was sent again slowly, and so was every block after it, once each
        self.assertEqual(self.events['writes_at'], [460800] + [115200] * 34)
        self.assertEqual(self.events['pieces'], 0, 'nothing had to be put right piece by piece')

    def test_a_good_board_is_written_at_the_fast_speed_all_the_way(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before), 0, self.said)
        self.assertEqual(self.events['speeds'], [460800])
        self.assertEqual(self.events['writes_at'], [460800] * 34)

    def test_when_the_low_speed_does_not_help_the_fast_one_is_taken_again(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, flaky=True), 0, self.said)
        self.assertEqual(self.said[-1], 'RESULT ok')
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)
        self.assertEqual(self.events['speeds'], [460800, 115200, 460800])
        # The first block fast and slow, the second slow, then fast again to the end
        self.assertEqual(self.events['writes_at'][:4], [460800, 115200, 115200, 460800])
        self.assertTrue(all(at == 460800 for at in self.events['writes_at'][3:]))
        self.assertGreater(self.events['pieces'], 30)

    def test_a_factory_cat_is_left_alone_unless_asked_to_prepare_it(self):
        before = memory(FACTORY_TABLE, program('old-start', 20_000), program('factory', 1_200_000))
        self.assertEqual(self.run_flasher(before), 3)
        self.assertEqual(self.said[-1], 'RESULT failed layout')
        self.assertEqual(self.after, before)
        self.assertEqual(self.events['writes'], [])
        self.assertFalse(os.path.exists(self.path('backup.bin')))
        # It is restarted, so that it runs its old program again and does not stay dark in upload mode
        self.assertEqual(self.events['reset'], 'hard-reset')
        self.assertTrue(self.events.get('closed'))

    def test_the_app_is_asked_in_the_same_connection_and_a_no_leaves_the_cat_alone(self):
        before = memory(FACTORY_TABLE, program('old-start', 20_000), program('factory', 1_200_000))
        for answer in ('no\n', '', 'maybe\n'):
            self.assertEqual(self.run_flasher(before, ask=answer), 3, answer)
            self.assertEqual(self.said, ['STATE connecting', 'STATE connected', 'ASK prepare', 'RESULT failed layout'], answer)
            self.assertEqual(self.after, before)
            self.assertEqual(self.events['reset'], 'hard-reset')
            self.assertEqual(len(self.events['connects']), 1)

    def test_the_app_says_yes_and_the_cat_is_prepared_without_connecting_again(self):
        before = memory(FACTORY_TABLE, program('old-start', 20_000), program('factory', 1_200_000))
        self.assertEqual(self.run_flasher(before, ask='yes\n', flaky=True), 0, self.said)
        self.assertEqual(self.said[:3], ['STATE connecting', 'STATE connected', 'ASK prepare'])
        self.assertEqual(self.said[-1], 'RESULT ok')
        self.assertEqual(len(self.events['connects']), 1)
        self.assertEqual(read(self.path('whole.bin')), before)
        self.assertEqual(self.after[0x1000:0x1000 + len(BOOTLOADER)], BOOTLOADER)
        self.assertEqual(self.after[0x8000:0x8000 + len(TABLE)], TABLE)
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)

    def test_a_cat_that_has_room_is_not_asked_anything(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, ask=''), 0, self.said)
        self.assertNotIn('ASK prepare', self.said)
        self.assertEqual(self.after[:0x10000], before[:0x10000])

    def test_a_cat_put_into_upload_mode_by_hand_is_not_restarted_out_of_it(self):
        before = memory(TABLE, BOOTLOADER, self.new)
        self.assertEqual(self.run_flasher(before, by_hand=True), 0, self.said)
        self.assertEqual(self.said[:3], ['STATE connecting', 'STATE boot', 'STATE connected'])
        # One try that restarts the cat, then only listening
        self.assertEqual(self.events['connects'], ['default-reset', 'no-reset'])

    def test_a_factory_cat_is_prepared_and_then_gets_the_program(self):
        before = memory(FACTORY_TABLE, program('old-start', 20_000), program('factory', 1_200_000))
        self.assertEqual(self.run_flasher(before, prepare=True, flaky=True), 0, self.said)
        self.assertEqual(self.said[-1], 'RESULT ok')
        self.assertIn('STATE backup 64 64', self.said)   # the whole memory
        self.assertIn('STATE write 37 37', self.said)    # division, mark, start-up part, 34 blocks of program
        self.assertEqual(read(self.path('whole.bin')), before)
        self.assertEqual(self.after[0x1000:0x1000 + len(BOOTLOADER)], BOOTLOADER)
        self.assertEqual(self.after[0x8000:0x8000 + len(TABLE)], TABLE)
        self.assertEqual(self.after[0xE000:0x10000], OTADATA)
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)
        self.assertEqual(self.after[:0x1000], before[:0x1000])
        self.assertEqual(self.after[0x9000:0xE000], before[0x9000:0xE000])  # the settings stay
        self.assertEqual(self.events['reset'], 'hard-reset')
        # The division is written before the program: without it the program would have no room
        self.assertEqual(self.events['writes'][0][0], 0x8000)

    def test_preparing_is_asked_for_but_not_needed(self):
        before = memory(TABLE, program('other-start', 20_000), program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, prepare=True), 0, self.said)
        self.assertEqual(self.after[:0x10000], before[:0x10000])  # a cat that has room keeps its own start-up part
        self.assertFalse(os.path.exists(self.path('whole.bin')))
        self.assertTrue(os.path.exists(self.path('backup.bin')))

    def test_a_cat_with_too_little_memory_is_left_alone(self):
        before = memory(FACTORY_TABLE, program('old-start', 20_000), program('factory', 1_200_000))
        self.assertEqual(self.run_flasher(before, prepare=True, size_id=21), 3)
        self.assertEqual(self.said[-1], 'RESULT failed small')
        self.assertEqual(self.after, before)
        self.assertEqual(self.events['reset'], 'hard-reset')

    def test_another_gadget_is_left_alone(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, chip='ESP32-S3'), 3)
        self.assertEqual(self.said[-1], 'RESULT failed chip')
        self.assertEqual(self.after, before)
        self.assertEqual(self.events['reset'], 'hard-reset')

    def test_waits_for_boot_and_gives_up_in_time(self):
        before = memory(TABLE, BOOTLOADER, self.new)
        self.assertEqual(self.run_flasher(before, silent=1), 0, self.said)
        self.assertEqual(self.said[:3], ['STATE connecting', 'STATE boot', 'STATE connected'])
        self.assertEqual(self.run_flasher(before, silent=10 ** 9), 2)
        self.assertEqual(self.said, ['STATE connecting', 'STATE boot', 'RESULT failed silent'])

    def test_a_file_that_is_not_a_program_is_refused_before_the_cat_is_touched(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        with open(self.path('bad.bin'), 'wb') as file:
            file.write(b'\x00' + self.new[1:])
        self.assertEqual(self.run_flasher(before, program_file=self.path('bad.bin')), 6)
        self.assertEqual(self.said, ['RESULT failed file'])
        self.assertEqual(self.after, before)

    def test_a_cable_that_falls_out_while_writing_is_a_failed_write(self):
        before = memory(TABLE, BOOTLOADER, program('old', 2_100_000))
        self.assertEqual(self.run_flasher(before, die_at_write=5), 7)
        self.assertEqual(self.said[-1], 'RESULT failed write')
        self.assertIn('STATE write 5 34', self.said)
        # Doing it again finishes the job
        self.assertEqual(self.run_flasher(self.after), 0, self.said)
        self.assertEqual(self.after[0x10000:0x10000 + len(self.new)], self.new)


if __name__ == '__main__':
    unittest.main()
