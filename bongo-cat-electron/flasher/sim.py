# A pretend cat for trying cat_flasher.py without one: usage  python sim.py <scenario.json> <flasher arguments...>
# The scenario: { "image": file with the cat's memory (changed in place), "flaky": true to leave bits unfinished
# as some real cats do, "chip": name, "size_id": 22 for 4 MB, "silent": how many times nothing answers,
# "busy": true when the port cannot be opened, "die_at_write": after how many writes the cable "falls out",
# "loses_above": a speed above which bytes get lost on the way, so that packed blocks come out wrong }
import json
import os
import random
import runpy
import sys

with open(sys.argv[1], encoding='utf-8') as file:
    scenario = json.load(file)
sys.argv = ['cat_flasher.py'] + sys.argv[2:]

import esptool.cmds as cmds  # noqa: E402
from esptool.util import FatalError  # noqa: E402
import hashlib  # noqa: E402
import time  # noqa: E402

time.sleep = lambda _seconds: None
with open(scenario['image'], 'rb') as file:
    memory = bytearray(file.read())
events = {'writes': [], 'erased': [], 'reset': False, 'pieces': 0, 'connects': [], 'speeds': [], 'writes_at': []}
speed = [115200]
rng = random.Random(7)


class Port:
    def close(self):
        events['closed'] = True


class Cat:
    CHIP_NAME = scenario.get('chip', 'ESP32')
    _port = Port()

    def change_baud(self, baud):
        speed[0] = baud
        events['speeds'].append(baud)

    def flash_id(self):
        return (scenario.get('size_id', 22) << 16) | 0x40C8

    def read_flash(self, address, length):
        return bytes(memory[address:address + length])

    def flash_md5sum(self, address, length):
        return hashlib.md5(memory[address:address + length]).hexdigest()

    def erase_region(self, address, length):
        assert address % 4096 == 0 and length % 4096 == 0, (address, length)
        events['erased'].append([address, length])
        memory[address:address + length] = b'\xff' * length

    def run_spiflash_command(self, command, data=b'', addr=None, addr_len=0):
        if command == 0x02:  # Programming can only turn ones into zeros
            events['pieces'] += 1
            for i, byte in enumerate(data):
                memory[addr + i] &= byte
        return 0

    def read_status(self, _bytes):
        return 0


def detect_chip(port, _baud, connect_mode='default-reset', connect_attempts=3):
    events['connects'].append(connect_mode)
    if scenario.get('busy'):
        raise FatalError(f"Could not open {port}, the port is busy or doesn't exist.")
    if scenario.get('silent', 0) > 0:
        scenario['silent'] -= 1
        raise FatalError('Failed to connect to Espressif device: Wrong boot mode detected (0x13)!')
    # A cat that goes into upload mode only by hand: restarting it from here throws it out again
    if scenario.get('by_hand') and connect_mode != 'no-reset':
        raise FatalError('Failed to connect to Espressif device: Wrong boot mode detected (0x13)!')
    return Cat()


def write_flash(esp, addr_data, **_options):
    for address, data in addr_data:
        if scenario.get('die_at_write') is not None and len(events['writes']) >= scenario['die_at_write']:
            raise OSError('the cable fell out')
        events['writes'].append([address, len(data)])
        events['writes_at'].append(speed[0])
        lossy = scenario.get('flaky') or speed[0] > scenario.get('loses_above', 10 ** 9)
        length = -(-len(data) // 4096) * 4096
        esp.erase_region(address - address % 4096, length)
        written = bytearray(data)
        if lossy:  # A few bits that should have become 0 stay 1
            for _ in range(max(1, len(data) // 9000)):
                at = rng.randrange(len(data))
                written[at] |= 1 << rng.randrange(8)
        memory[address:address + len(data)] = written
        if lossy:
            raise FatalError('MD5 of file does not match data in flash!')


cmds.detect_chip = detect_chip
cmds.run_stub = lambda esp: esp
cmds.attach_flash = lambda esp: None
cmds.write_flash = write_flash
cmds.reset_chip = lambda esp, how: events.__setitem__('reset', how)

code = 0
try:
    runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cat_flasher.py'), run_name='__main__')
except SystemExit as stop:
    code = stop.code or 0
finally:
    with open(scenario['image'], 'wb') as file:
        file.write(memory)
    with open(scenario['image'] + '.events.json', 'w') as file:
        json.dump(events, file)
sys.exit(code)
