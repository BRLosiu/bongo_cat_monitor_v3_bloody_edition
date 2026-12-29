What a cat that still has its factory division of memory needs besides the program (see cat_flasher.py, --prepare):

- `bootloader.bin` – the start-up part, written at 0x1000. It is the one from the author's own web flasher
  (Bongo_Cat_v2_webflasher, build/2-4-inch; the same file for all four screen variants), so it is what cats
  set up with that flasher already run.
- `partitions.bin` – the division of the memory, written at 0x8000: 3 MB for the program ("huge_app").
  The author's file; the build of this project gives the same one, byte for byte.
- `otadata.bin` – the mark "start the first program", written at 0xE000 (boot_app0.bin of the Arduino core).
