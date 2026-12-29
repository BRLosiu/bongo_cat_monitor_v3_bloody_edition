# Writes the cat's program and makes sure that every byte of it is right. Started by the app (src/cat-updater.js),
# packed into a program of its own by flasher/build.cmd, so that the user's computer needs no Python.
#
# Usage: cat-flasher --port COM4 --program firmware.bin [--backup copy.bin] [--log file] [--wait seconds]
#                    [--prepare | --ask-prepare] [--bootloader b.bin --partitions p.bin --otadata o.bin --full-backup whole.bin]
#
# A cat's memory is divided into parts by a small table. The program is written into the part that starts at
# 0x10000; everything else stays as it is. A cat that still has the division it left the factory with has too
# little room there. Only with --prepare is such a cat given the new division, the start-up part that goes with
# it and a mark that says "start the first program", after a copy of its whole memory has been made.
# With --ask-prepare the app is asked first, in the same connection: the line "ASK prepare" goes out, and the
# answer "yes" or "no" is read from the standard input. (A second connection is what cats are bad at: putting
# a cat into upload mode does not always work twice in a row.)
#
# However it ends, the cat is restarted, so that it runs whatever program it has. A cat left in upload mode has
# a dark screen and looks dead.
#
# What it tells the app, one line each on the standard output:
#   STATE connecting            trying to put the cat into upload mode by itself
#   STATE boot                  that did not work: the user has to hold BOOT, press RESET and let go of BOOT
#   STATE connected
#   STATE backup <done> <all>   copying what is on the cat now
#   STATE write <done> <all>
#   STATE verify
#   RESULT ok | RESULT failed <why>
# <why>: busy (the port is taken), silent (no cat in upload mode in time), chip (not an ESP32), layout (the cat's
# memory is divided differently and the program would not fit; --prepare deals with it), small (the cat's memory
# is too small altogether), file (a file to write is not what it should be), read (the cat's memory cannot be
# read; nothing was written), write (written, but it does not match: the cat needs it again).
#
# The memory of some cats leaves single bits unfinished, so an ordinary write fails its final check. Here those
# places are programmed once more, 64 bytes at a time, without erasing. A failed write can always be repeated:
# the part of the chip that listens for uploads cannot be overwritten.
import argparse
import hashlib
import os
import sys
import time

parser = argparse.ArgumentParser()
parser.add_argument('--port', required=True)
parser.add_argument('--program', required=True)
parser.add_argument('--backup')
parser.add_argument('--log')
parser.add_argument('--wait', type=float, default=180)
parser.add_argument('--prepare', action='store_true')
parser.add_argument('--ask-prepare', action='store_true')
parser.add_argument('--bootloader')
parser.add_argument('--partitions')
parser.add_argument('--otadata')
parser.add_argument('--full-backup')
args = parser.parse_args()

# The upload library writes its own progress to the standard output. That goes to the log; the app gets only our lines
app = os.fdopen(os.dup(1), 'w', encoding='ascii', errors='replace')
log = open(args.log, 'a', encoding='utf-8', errors='replace') if args.log else open(os.devnull, 'w')
sys.stdout = sys.stderr = log

import queue  # noqa: E402
import threading  # noqa: E402

import esptool.cmds as cmds  # noqa: E402  (after the output is redirected)
import serial  # noqa: E402
from esptool.util import FatalError  # noqa: E402

BOOTLOADER = 0x1000
PARTITIONS = 0x8000
OTADATA = 0xE000
START = 0x10000      # where the program goes
BLOCK = 0x10000
PIECE = 64
MEMORY = 0x400000    # the cat's memory: 4 MB
FAST = 460800        # the speed of sending while writing
SLOW = 115200        # the speed for a board that loses bytes at the fast one
ANSWER_WAIT = 600    # seconds the app has for answering a question


def note(*parts):
    print(time.strftime('%H:%M:%S'), *parts, file=log, flush=True)


def tell(*parts):
    print(*parts, file=app, flush=True)
    note('>', *parts)


def fail(why, code):
    tell('RESULT failed', why)
    sys.exit(code)


def padded(data):
    return data + b'\xff' * (-len(data) % PIECE)


def read_file(path, least, first_bytes=None):
    try:
        data = open(path, 'rb').read()
    except (OSError, TypeError):
        fail('file', 6)
    if len(data) < least or (first_bytes is not None and not data.startswith(first_bytes)):
        fail('file', 6)
    return data


def parts_of(table):
    """The parts a table divides the memory into: (name, kind, where it starts, how long it is)"""
    parts = []
    for at in range(0, len(table) - 31, 32):
        entry = table[at:at + 32]
        if entry[:2] != b'\xaa\x50':
            break
        parts.append((entry[12:28].rstrip(b'\0').decode('ascii', 'replace'), entry[2],
                      int.from_bytes(entry[4:8], 'little'), int.from_bytes(entry[8:12], 'little')))
    return parts


def room_for_program(table):
    """The size of the part that starts where the program goes and is meant for a program, or 0 without one"""
    return next((length for _name, kind, start, length in parts_of(table) if kind == 0 and start == START), 0)


program = read_file(args.program, 0x1000, b'\xe9')  # Every ESP32 program starts with this byte
size = len(program)
program = padded(program)
may_prepare = args.prepare or args.ask_prepare
if may_prepare:
    bootloader = padded(read_file(args.bootloader, 0x1000, b'\xe9'))
    new_table = padded(read_file(args.partitions, 96, b'\xaa\x50'))
    otadata = padded(read_file(args.otadata, 0x2000))
    # What is about to be written has to be right in itself: room for the program, and nothing over its neighbours
    if room_for_program(new_table) < size or len(bootloader) > PARTITIONS - BOOTLOADER or len(new_table) > 0x1000 or len(otadata) != START - OTADATA:
        fail('file', 6)
    if any(start + length > MEMORY for _name, _kind, start, length in parts_of(new_table)):
        fail('file', 6)


def connect():
    """
    Waits for a cat in upload mode. First the cable is asked to put it there, which restarts the cat. If the cat
    does not answer, the user is asked to do it by hand, and from then on the cat is only listened to: another
    restart from here would throw it out of upload mode again, and a cat restarted every few seconds shows nothing.
    """
    end = time.time() + args.wait
    busy_since = None
    asked = False
    while True:
        try:
            if asked:
                return cmds.detect_chip(args.port, 115200, connect_mode='no-reset', connect_attempts=2)
            return cmds.detect_chip(args.port, 115200, connect_attempts=4)
        except (FatalError, OSError) as error:
            text = str(error).splitlines()[0][:120] if str(error) else type(error).__name__
            if 'Could not open' in text or isinstance(error, serial.SerialException):
                # The port cannot be opened: taken by a program, or the cable is out
                note('port:', text)
                busy_since = busy_since or time.time()
                if time.time() - busy_since > 15:
                    fail('busy', 5)
            else:  # Opened, but nothing in upload mode answers
                note('no answer:', text)
                busy_since = None
                if not asked:
                    tell('STATE boot')
                    asked = True
        if time.time() > end:
            fail('silent', 2)
        time.sleep(0.5)


def same(esp, address, data):
    return esp.flash_md5sum(address, len(data)) == hashlib.md5(data).hexdigest()


def finish_piece(esp, address, data):
    esp.run_spiflash_command(0x06)  # write enable
    esp.run_spiflash_command(0x02, data=data, addr=address, addr_len=24)  # program
    for _ in range(200):
        if not esp.read_status(1) & 1:
            return
    raise FatalError('flash stays busy')


def write_block(esp, address, data, packed=True):
    if packed:
        try:
            cmds.write_flash(esp, [(address, data)])
        except FatalError as error:
            note('block', hex(address), str(error).splitlines()[0][:100])  # The comparison afterwards deals with it
        return
    # The tool sends data packed, and some blocks fail to unpack on the board. They are erased and
    # then programmed piece by piece, which needs no packing.
    esp.erase_region(address, -(-len(data) // 4096) * 4096)
    for i in range(0, len(data), PIECE):
        finish_piece(esp, address + i, data[i:i + PIECE])


def repair_block(esp, address, data):
    """Returns True when the block matches"""
    for attempt in range(4):
        if same(esp, address, data):
            return True
        now = esp.read_flash(address, len(data))
        for i in range(0, len(data), PIECE):
            is_, should = now[i:i + PIECE], data[i:i + PIECE]
            if is_ == should:
                continue
            if any(y & ~x for x, y in zip(is_, should)):
                write_block(esp, address, data, packed=attempt == 0)  # A missing 1 comes back only with erasing
                break
            finish_piece(esp, address + i, should)
    return same(esp, address, data)


def copy_to_file(esp, start, length, path):
    """Copies a stretch of the cat's memory into a file, checking every block that was read"""
    copy = b''
    count = -(-length // BLOCK)
    for number in range(count):
        address = start + number * BLOCK
        now = esp.read_flash(address, min(BLOCK, start + length - address))
        if not same(esp, address, now):  # Read wrong; nothing has been written yet, so it is safe to stop
            note('cannot read', hex(address))
            leave('read', 4)
        copy += now
        tell('STATE backup', number + 1, count)
    with open(path, 'wb') as file:
        file.write(copy)
    note('copied', len(copy), 'bytes to', path)


def leave(why, code):
    """Gives up with the cat connected: it is restarted first, so that it does not stay dark in upload mode"""
    try:
        cmds.reset_chip(esp, 'hard-reset')
        esp._port.close()
    except Exception as error:  # noqa: BLE001  (the cable may be out; the outcome is reported all the same)
        note('could not restart the cat:', str(error)[:120])
    fail(why, code)


def app_says_yes(question):
    """Asks the app and waits for "yes" on the standard input; anything else, silence included, is a no"""
    answers = queue.Queue()
    threading.Thread(target=lambda: answers.put(sys.stdin.readline()), daemon=True).start()
    tell('ASK', question)
    try:
        answer = answers.get(timeout=ANSWER_WAIT).strip().lower()
    except queue.Empty:
        answer = ''
    note('answer:', answer or '(none)')
    return answer == 'yes'


tell('STATE connecting')
esp = connect()
note('chip', esp.CHIP_NAME)
if esp.CHIP_NAME != 'ESP32':
    leave('chip', 3)
tell('STATE connected')

try:
    esp = cmds.run_stub(esp)
    cmds.attach_flash(esp)
    esp.change_baud(FAST)
    table = esp.read_flash(PARTITIONS, 0xC00)
    memory = 1 << ((esp.flash_id() >> 16) & 0xFF)
except (FatalError, OSError) as error:
    note('cannot start:', str(error)[:200])
    leave('read', 4)
for part in parts_of(table):
    note('part', part[0], 'type', part[1], hex(part[2]), hex(part[3]))
room = room_for_program(table)
note('room', room, 'needed', size, 'memory', memory)

program_blocks = [(START + i, program[i:i + BLOCK]) for i in range(0, len(program), BLOCK)]
prepare = room < size
if prepare and memory < MEMORY:
    leave('small', 3)
if prepare and not (args.prepare or (args.ask_prepare and app_says_yes('prepare'))):
    leave('layout', 3)

try:
    if prepare:
        # The whole memory, so that the cat can be put back exactly as it was
        if args.full_backup:
            copy_to_file(esp, 0, MEMORY, args.full_backup)
    elif args.backup:
        copy_to_file(esp, START, len(program), args.backup)
except (FatalError, OSError) as error:
    note('copying failed:', str(error)[:200])
    leave('read', 4)

# The new division and what goes with it come first: they are small, and without them the program has no room
blocks = ([(PARTITIONS, new_table), (OTADATA, otadata), (BOOTLOADER, bootloader)] if prepare else []) + program_blocks
try:
    # Some boards lose bytes on the way at the fast speed. A block sent packed then does not unpack right, and every
    # block has to be put right piece by piece, with a thousand small commands each: slow, and long enough for the
    # connection to drop in the middle (seen on a real cat: 13 blocks repaired one by one, the port gone at the 14th).
    # So after the first block that does not match, sending goes on at a low speed. If two blocks in a row do not
    # match there either, the board has another reason (bits its memory leaves unfinished): then back to the fast speed.
    slow, failed_slow = False, 0
    for number, (address, data) in enumerate(blocks, 1):
        if not same(esp, address, data):
            write_block(esp, address, data)
            if not same(esp, address, data):
                if not slow and failed_slow < 2:
                    note('block', number, 'did not match after the fast sending: going on at', SLOW)
                    esp.change_baud(SLOW)
                    slow = True
                    write_block(esp, address, data)
                    if not same(esp, address, data):
                        failed_slow += 1
                elif slow:
                    failed_slow += 1
                if slow and failed_slow >= 2:
                    note('the low speed did not help: back to', FAST)
                    esp.change_baud(FAST)
                    slow = False
            elif slow:
                failed_slow = 0
        note('block', number, 'of', len(blocks), hex(address), 'right' if repair_block(esp, address, data) else 'WRONG')
        tell('STATE write', number, len(blocks))

    tell('STATE verify')
    time.sleep(5)
    wrong = [hex(address) for address, data in blocks if not same(esp, address, data)]
    if wrong:
        note('wrong blocks', wrong)
        leave('write', 7)
    cmds.reset_chip(esp, 'hard-reset')
except (FatalError, OSError) as error:
    note('writing failed:', str(error)[:200])
    leave('write', 7)
try:
    esp._port.close()
except Exception:  # noqa: BLE001  (the port may be gone with the cable)
    pass

tell('RESULT ok')
