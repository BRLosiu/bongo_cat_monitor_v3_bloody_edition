/**
 * Outfits drawn for this app. Every one is drawn straight and then tilted like the cat's head.
 * scripts/build-extra-outfits.js turns them into the files the app uses. An outfit with a picture in
 * scripts/outfit-pictures uses that picture instead; the drawing here is then only its name and a spare.
 * mirror: only the left half is written, its last column is the middle.
 */
const SIZE = 64;

const HATS = {
  korona: { name: 'Korona',
    colors: { y: 'ffc83d', Y: 'fff0a0', d: 'd18a1a', r: 'e8274b', R: 'ff9db0', b: '2f7dff', B: 'a9d0ff' },
    parts: [
      { at: [38, 22], mirror: true, art: `
...........##
..........#yY
.##.......#yY
#Yy#.....#yyY
#Yy#.....#yyY
#Yyy#...#yyyY
#Yyyy#.##yyyY
#Yyyyy#yyyyyY
#Yyyyyyyyyyyy
#yyyyyyyyyyyy
#dddddddddddd
#yYbBbYYYYrRr
#yybbbyyyyrrr
#dddddddddddd
#############` },
      { at: [31, 7], slope: 0, lean: 0, art: `
.###.
#Bbb#
#bbb#
#bbb#
.###.` },
      { at: [42, 9], slope: 0, lean: 0, art: `
.###.
#Rrr#
#rrr#
#rrr#
.###.` },
      { at: [53, 14], slope: 0, lean: 0, art: `
.###.
#Bbb#
#bbb#
#bbb#
.###.` }] },
  wiking: { name: 'Hełm wikinga',
    colors: { w: 'fff6df', c: 'd2bd8c', s: 'a7b4c2', S: 'e3ebf2', k: '6f7d8c', b: 'b8742a', B: 'ffc766', o: 'e8922e', O: 'ffc266', d: 'b5651d', r: 'b3262b', y: 'cfd6e0' },
    parts: [
      { at: [23, 18], slope: 0, lean: 0, art: `
.##.........
#ww#........
#www#.......
#wwww#......
#wwwww#.....
.#wwwww##...
.#cwwwwww##.
..#cwwwwww#.
...#ccwwww#.
....##cccc#.
......#####.` },
      { at: [51, 24], slope: 0, lean: 0, art: `
.........##.
........#ww#
.......#www#
......#wwww#
.....#wwwww#
...##wwwww#.
.##wwwwwwc#.
.#wwwwwwc#..
.#wwwwcc#...
.#cccc##....
.#####......` },
      { at: [38, 23], mirror: true, art: `
.......#####
.....##SssbB
...##SSsssbB
..#SSsssssbB
..#SssssssbB
.#SSssssssbB
.#SsssssskbB
.#ssssssskbB
##bbbbbbbbbb
#bbBbbbBbbbB
#bbbbbbbbbbb
############` },
      // A beard under the mouth, which stays in sight; it hangs the way the face is tilted
      { at: [26, 40], lean: 0.33, art: `
.###########.
#oOooooOooOo#
#ooOoooooOoo#
.#ooooOoooo#.
.#odoooodoo#.
..#ooodooo#..
..#doooood#..
...#ooooo#...
...#yyyyy#...
....#odo#....
.....###.....` }],
    // A scar through the left eye: above it and below it
    extra: [[23, 21, 'r'], [23, 22, 'r'], [22, 23, 'r'], [21, 28, 'r'], [20, 29, 'r'], [20, 30, 'r']] },
  pirat: { name: 'Kapelusz pirata',
    colors: { k: '34344a', K: '55557a', w: 'ffffff', g: 'c9ccd8', t: 'f2b632' },
    parts: [
      { at: [38, 23], mirror: true, art: `
...........#####
.........##kkkkk
.......##KKkkkkk
......#KKkkkkwww
.....#KKkkkkwwww
.....#Kkkkkkw##w
....#KKkkkkkw##w
....#Kkkkkkkkww#
.##.#kkkkkkkkwww
#kk##kkkkwkkkw#w
#Kkkkkkkkwwkkkkk
#Kkkkkkkkkkwwgkk
.#ttkkkkkkkkkgww
..##tttkkkkwwgkk
....###tttttttkk
.......###tttttt
..........######` },
      { at: [22, 28], slope: 0, lean: 0, art: `
.####.
#Kkkk#
#kkkk#
#kkkk#
#kkkk#
#kkkk#
.####.` }],
    extra: [[18, 22, '#'], [25, 21, '#'], [26, 20, '#'], [27, 20, '#'], [28, 19, '#']] },
  kucharz: { name: 'Czapka kucharza', at: [38, 22], mirror: true,
    colors: { w: 'ffffff', g: 'cfd6e4', G: 'aab4c8' },
    art: `
........######
.....###wwwwww
..###wwwgwwwww
.#wwwwwwwwwwww
#wwwwwwwwwwwww
#wwwwwwwwwwwww
#gwwwwgwwwwwww
#ggwwwgwwwwgww
.#ggwwggwwwgww
..##gwwgwwwgww
....#wwgwwwgww
....#wwwwwwwww
....#GGGGGGGGG
....#wwwwwwwww
....#gwwwwwwww
....#ggggggggg
....##########` },
  kowboj: { name: 'Kapelusz kowbojski', at: [38, 23], mirror: true,
    colors: { b: 'a9642c', l: 'd08a48', d: '7a431a', r: '5a1f16', y: 'ffd34d' },
    art: `
...........###...
..........#lbb##.
.........#lbbbbb#
.........#lbbbbbd
.........#lbbbbbd
........#llbbbbbb
........#lbbbbbbb
.##.....#lbbbbbbb
#lb#....#rrrrrrry
#lbb##..#rrrrrryr
.#lbbb###rrrrrrry
.#llbbbbddddddddd
..##llbbbbbbbbbbb
....##lllbbbbbbbb
......###llllllll
.........########` },
  sluchawki: { name: 'Słuchawki gamingowe',
    colors: { k: '3a3a55', K: '7a7aa8', c: '262638', C: '27e0ff', P: 'ff3fb4' },
    parts: [
      { at: [35, 29], mirror: true, lean: 0.25, art: `
.....................#
..............#######K
..........####KKKKKKKk
........##KKKKkkkkkkk#
.......#KKkkkk#######.
.....##Kkkk###........
....#KKkk##...........
...#Kkkk#.............
...#kkk#..............
..#Kkk#...............
..####................
.#ccc#................
#cCCCc#...............
#cCPCc#...............
#cCPCc#...............
#cCPCc#...............
#cCCCc#...............
.#ccc#................
..###.................` }] },
  mikolaj: { name: 'Czapka Mikołaja',
    colors: { r: 'e5202b', R: 'ff6a6a', d: 'a80f1c', w: 'ffffff', g: 'cfd9ea' },
    parts: [
      { at: [40, 23], art: `
..........######...........
........##rrrrrr###........
.......#RRrrrrrrrrr##......
......#RRrrrrrrrrrrrr#.....
.....#RRrrrrrrrrrrrrrr#....
.....#Rrrrrrrrrrrdrrrrr#...
....#RRrrrrrrrrrrddrrrrr#..
....#Rrrrrrrrrrrrrddrrrr#..
...#RRrrrrrrrrrrrrdd#drrr#.
...#Rrrrrrrrrrrrrrdd#ddrr#.
..###################.####.
.#wwwwwwwwwwwwwwwwwww#.....
#wwwwwwwwwwwwwwwwwwwww#....
#wwwwwwwwwwwwwwwwwwwww#....
#gwwwgwwwwgwwwwgwwwggg#....
.#ggggggggggggggggggg#.....
..###################......` },
      { at: [54, 28], slope: 0, lean: 0, art: `
..####..
.#wwww#.
#wwwwww#
#wwwwwg#
#wwwwgg#
.#gggg#.
..####..` }] },
  aureola: { name: 'Aniołek',
    colors: { y: 'ffd84a', Y: 'fff6b8', d: 'e59a1c', w: 'ffffff', g: 'c9d6ee' },
    parts: [
      // The wings grow from the middle of the back; the part behind the cat is left out
      { at: [41, 29], slope: 0, lean: 0, art: `
.....###.....................................
....#www#....................................
..####ww##...................................
.#www#ggww#..................................
.#wwwwwgwww#.................................
..###wwggggw##...............................
.##wgggggggwgw#..............................
#wwwwwwgww.wgw#..............................
.#w##gggw...www#.............................
..##wwww.....www#............................
...#ww........www#...........................
................ww#...............#.....#....
..................w#........#..###w#####w##..
.........................###w##wgwwwwwwwwww#.
........................#wwwwwww...ggggg#w#..
..........................wwww.....ggwwww###.
...................................wggwwwwww#
...................................gggg##www#
...................................wgwwww###.
...................................ww#www#...
...................................www#www#..
...................................#ww####...
....................................##.......` },
      // The halo floats above the middle of the head, between the wings
      { at: [40, 13], mirror: true, lean: 0, art: `
....######
.###YYYYYY
#YYy######
#Yy#......
#yyy######
.###dddddd
....######` }] },
  okulary: { name: 'Okulary „deal with it”',
    colors: { w: 'ffffff' },
    // A straight bar, two stepped lenses and three white squares on each. The lenses are tall enough
    // to hide the eyes also when they blink and sleep, on every fur
    parts: [
      { at: [28, 30], lean: 0, art: `
##########################
##w#########..##w#########
###w########..###w########
.###w######....###w######.
..#########.....#########.
...#######.......#######..` }] },
  blazen: { name: 'Błazen',
    colors: { p: '8a3fd1', P: 'b987ee', g: '2fbf71', G: '8bedb4', y: 'ffd23f', d: 'c9931a' },
    parts: [
      { at: [38, 22], mirror: true, art: `
...............##
..............#gG
..............#gG
....####.....#ggG
..##Pppp##...#ggG
.#Pppppppp#.#gggG
#Ppp##pppppp#gggG
#pp#..#pppppp#ggG
#pp#...#ppppp#ggG
.##.....#pppp#ggG
........#ppppp#gG
........#yyyyyyyy
........#yydyydyy
........#########` },
      { at: [23, 16], slope: 0, lean: 0, art: `
.###.
#yyy#
#yyy#
#ddd#
.###.` },
      { at: [42, 10], slope: 0, lean: 0, art: `
.###.
#yyy#
#yyy#
#ddd#
.###.` },
      { at: [56, 27], slope: 0, lean: 0, art: `
.###.
#yyy#
#yyy#
#ddd#
.###.` }] },
  smigielko: { name: 'Czapka ze śmigiełkiem',
    colors: { r: 'ef3b3b', b: '2f80ff', y: 'ffd23f', g: '3ccf6a', k: '5a5f73', w: 'ffffff' },
    parts: [
      { at: [38, 22], mirror: true, art: `
.......######
....###bbyyyy
...#rrbbbyyyy
..#rrrbbbyyyy
.#rrrrbbbyyyy
.#rrrbbbbyyyy
.#rrrbbbbyyyy
#rrrrbbbbyyyy
#############` },
      { at: [41, 13], slope: 0, lean: 0, art: `
#k#
#k#
#k#
#k#` },
      { at: [35, 10], slope: 0, lean: 0, art: `
.######...
#rrrrrr##.
#rrrrrrrr#
.########.` },
      { at: [46, 11], slope: 0, lean: 0, art: `
...######.
.##gggggg#
#gggggggg#
.########.` }] },
  krolik: { name: 'Królicze uszy',
    colors: { p: 'ff8fbf', P: 'ffd0e4', d: 'e0609a', k: '3a3a55' },
    parts: [
      { at: [41, 24], lean: 0.33, art: `
.##................##.
#dd#..............#dd#
#pdd#............#ddp#
#ppdd#..........#ddpp#
#PPpdd#........#ddpPP#
#pPppdd#......#ddppPp#
#pPpppdd#....#ddpppPp#
#pPPpppd#....#dpppPPp#
#ppPpppdd#..#ddpppPpp#
#ppPPpppd#..#dpppPPpp#
#pppPpppdd##ddpppPppp#
#pppPpppdd##ddpppPppp#
.#ppPPpppd##dpppPPpp#.
.#pppPpppd##dpppPppp#.
..#ppPPppd##dppPPpp#..
...#pppppd##dppppp#...
....#ppppd##dpppp#....
.....#ppd#..#dpp#.....
......#pd#..#dp#......
#kkkkkkkkkkkkkkkkkkkk#
.####################.` }] },
  pacholek: { name: 'Pachołek',
    colors: { o: 'ff7a1a', O: 'ffab5e', w: 'ffffff', W: 'ffffff', d: 'c9500a' },
    parts: [
      { at: [38, 22], mirror: true, art: `
............##
...........#oO
...........#oO
..........#ooO
..........#wwW
.........#wwwW
.........#wwwW
........#ooooO
........#ooooO
.......#oooooO
.......#wwwwwW
......#wwwwwwW
......#ooooooO
.....#oooooooO
..############
.#oooooooooooo
.#dddddddddddd
.#############` }] },
  irokez: { name: 'Irokez',
    colors: { m: 'c2267e', M: 'ff7cc8', p: '9a1c66', k: '2a1a2e' },
    // A crest along the head: from the forehead above the nose to the back, dark at the roots
    parts: [
      { at: [36, 26], slope: 0, lean: 0, art: `
....................#....
............#......#M#.#.
...........#M#..#.#MM##M#
...........#M#.#M##MM#MM#
...........#M##MM#pp##MM#
....#...#.#MM##MM#pp#mm#.
...#M#.#M##pp##mmpppmmm#.
...#MM##MM#pppmmmpppmmm#.
.#..#M##MM#pppmmmppmmm#..
#M#.#pp#Mm#pppmmmppmmm#..
.#M##pp#mmmpppmmpppmmm#..
.#MM#pppmmmpppmmppkmm#...
.#mmmpppmmmpppmmkpkkk#...
.#mmmppppmmpppkkkkkkk#...
..#mmmpppmmkkkkkkkkk#....
..#mmmpppkkkkkkkkkkk#....
..#mmmmkkkkkkkkkk###.....
...#mkkkkkkkkkk##........
...#kkkkkkk####..........
...#kkkkk##..............
....#kk##................
.....##..................` }] },
  statek: { name: 'Papierowy statek',
    colors: { w: 'ffffff', g: 'cdd6e6', G: '9fadc6' },
    parts: [
      { at: [38, 23], mirror: true, art: `
...............#
..............#w
.............#ww
............#www
...........#wwww
..........#wwwww
.........#wwwwww
.#......#wwwwwww
#w##...#wwwwwwww
#wgg###GGGGGGGGG
.#wwwwwwwwwwwwww
.#wwwwwwwwwwwwww
..#wwwwwwwwwwwww
..#ggggggggggggg
...#############` }] },
  samuraj: { name: 'Hełm samuraja',
    colors: { r: 'c4202f', R: 'f0606a', d: '7d1220', y: 'ffd23f', Y: 'fff3a8', k: '2b2b3d', K: '55557a' , t: 'f3e2c0'},
    parts: [
      { at: [38, 24], mirror: true, art: `
.........######
......###rrrrrR
.....#RRrr#rrrR
....#RRrrr#rrrR
....#Rrrrr#rrrR
...#RRrrrr#rrrR
...#Rrrrrr#rrrR
...#rrrrrr#rrrR
..#yyyyyyyyyyyy
.##############
#KKkkkkkkkkkkkk
#Kkkkkkkkkkkkkk
.##############` },
      { at: [42, 14], mirror: true, slope: 0.2, lean: 0.1, art: `
.##.........
#Yy#........
#Yyy#.......
.#Yy#.......
.#Yyy#......
..#Yyy##....
...#Yyyy####
....##yyyyyy
......###yyy
........####` },
      // The mask covers the mouth and leans the way the face does; its nose reaches up between the eyes
      { at: [26, 38], mirror: 'even', lean: 0.33, art: `
........##
.......#Rr
#######Rrr
#RRrrrrRrr
#Rrrrrrrrd
#rrddrrrdd
.#r#######
.#tt#ttttt
.#tt######
..#trrrrrr
...#######` }] },
  impreza: { name: 'Czapka imprezowa',
    colors: { b: '3fa9ff', p: 'ff5fa2', y: 'ffd93b' },
    parts: [
      { at: [40, 22], mirror: true, lean: 0.2, art: `
.....###
....#yyy
....#yyy
.....###
......#b
......#b
.....#bb
.....#pp
....#ppp
....#bbb
...#bbbb
...#pppp
..#ppppp
..#bbbbb
.#bbbbbb
.#pppppp
#ppppppp
########` }] },
  biret: { name: 'Biret',
    colors: { K: '55557a', k: '2e2e44', y: 'ffd93b', Y: 'd99a1c' },
    parts: [
      { at: [40, 23], mirror: true, lean: 0.2, art: `
.........###
......###KKK
...###KKKKKK
###KKKKKKKKK
...###kkkkkk
......###kkk
......#kk###
......#kkkkk
......#kkkkk
......######` },
      { at: [48, 25], slope: 0, lean: 0, art: `
#y#
#y#
#y#
#y#
#Y#
#Y#
###` }] },
  fez: { name: 'Fez',
    colors: { r: 'c8202f', R: 'f0606a', d: '8a1220', y: 'ffd93b' },
    parts: [
      { at: [40, 22], mirror: true, lean: 0.2, art: `
..#####
.#RRrrr
.#Rrrrr
.#Rrrrr
#RRrrrr
#Rrrrrr
#Rrrrrr
#Rrrrrr
#dddddd
#######` },
      { at: [46, 19], slope: 0, lean: 0, art: `
##...
#y#..
.#y#.
..#y#
..#y#
..#y#
..###` }] },
  zimowa: { name: 'Czapka zimowa i szalik',
    colors: { b: '2f7dd6', B: '7ab8ff', w: 'ffffff', W: 'f4f6ff', g: 'c9d2ea' },
    parts: [
      { at: [39, 23], mirror: true, lean: 0, art: `
......########
...###bBBbbbbb
..#bbBBbbbbbbb
.#bbBbbbbbbbbb
.#bBbbbbbbbbbb
#bbbbbbbbbbbbb
#wbwbwbwbwbwbw
#bwbwbwbwbwbwb
#bbbbbbbbbbbbb
#WWWWWWWWWWWWW
#WgWWgWWgWWgWW
#WgWWgWWgWWgWW
##############` },
      { at: [39, 12], slope: 0, lean: 0, art: `
..###..
.#www#.
#wwwww#
#wwwwg#
#wwwgg#
.#ggg#.
..###..` }],
    // The scarf follows the lower edge of the body, between the paws
    extra: [[17, 30, '#'], [17, 31, 'b'], [17, 32, 'b'], [17, 33, 'b'], [17, 34, '#'], [18, 30, '#'], [18, 31, 'w'], [18, 32, 'w'], [18, 33, 'w'], [18, 34, '#'], [19, 30, '#'], [19, 31, 'w'], [19, 32, 'w'], [19, 33, 'w'], [19, 34, '#'], [20, 30, '#'], [20, 31, 'b'], [20, 32, 'b'], [20, 33, 'b'], [20, 34, '#'], [21, 31, '#'], [21, 32, 'b'], [21, 33, 'b'], [21, 34, 'b'], [21, 35, '#'], [22, 31, '#'], [22, 32, 'w'], [22, 33, 'w'], [22, 34, 'w'], [22, 35, '#'], [23, 31, '#'], [23, 32, 'w'], [23, 33, 'w'], [23, 34, 'w'], [23, 35, '#'], [24, 31, '#'], [24, 32, 'b'], [24, 33, 'b'], [24, 34, 'b'], [24, 35, '#'], [25, 32, '#'], [25, 33, 'b'], [25, 34, 'b'], [25, 35, 'b'], [25, 36, '#'], [26, 32, '#'], [26, 33, 'w'], [26, 34, 'w'], [26, 35, 'w'], [26, 36, '#'], [27, 32, '#'], [27, 33, 'w'], [27, 34, 'w'], [27, 35, 'w'], [27, 36, '#'], [28, 32, '#'], [28, 33, 'b'], [28, 34, 'b'], [28, 35, 'b'], [28, 36, '#'], [29, 33, '#'], [29, 34, 'b'], [29, 35, 'b'], [29, 36, 'b'], [29, 37, '#'], [30, 33, '#'], [30, 34, 'w'], [30, 35, 'w'], [30, 36, 'w'], [30, 37, '#'], [31, 33, '#'], [31, 34, 'w'], [31, 35, 'w'], [31, 36, 'w'], [31, 37, '#'], [32, 33, '#'], [32, 34, 'b'], [32, 35, 'b'], [32, 36, 'b'], [32, 37, '#'], [33, 34, '#'], [33, 35, 'b'], [33, 36, 'b'], [33, 37, 'b'], [33, 38, '#'], [34, 34, '#'], [34, 35, 'w'], [34, 36, 'w'], [34, 37, 'w'], [34, 38, '#'], [35, 34, '#'], [35, 35, 'w'], [35, 36, 'w'], [35, 37, 'w'], [35, 38, '#'], [36, 34, '#'], [36, 35, 'b'], [36, 36, 'b'], [36, 37, 'b'], [36, 38, '#'], [37, 35, '#'], [37, 36, 'b'], [37, 37, 'b'], [37, 38, 'b'], [37, 39, '#'], [38, 35, '#'], [38, 36, 'w'], [38, 37, 'w'], [38, 38, 'w'], [38, 39, '#'], [39, 35, '#'], [39, 36, 'w'], [39, 37, 'w'], [39, 38, 'w'], [39, 39, '#'], [16, 30, '#'], [16, 31, '#'], [16, 32, '#'], [40, 36, '#'], [40, 37, '#'], [40, 38, '#'], [19, 35, '#'], [20, 35, 'b'], [21, 35, 'b'], [22, 35, 'b'], [23, 35, 'b'], [24, 35, '#'], [19, 36, '#'], [20, 36, 'b'], [21, 36, 'b'], [22, 36, 'b'], [23, 36, 'b'], [24, 36, '#'], [19, 37, '#'], [20, 37, 'w'], [21, 37, 'w'], [22, 37, 'w'], [23, 37, 'w'], [24, 37, '#'], [19, 38, '#'], [20, 38, 'w'], [21, 38, 'w'], [22, 38, 'w'], [23, 38, 'w'], [24, 38, '#'], [19, 39, '#'], [20, 39, 'b'], [21, 39, 'b'], [22, 39, 'b'], [23, 39, 'b'], [24, 39, '#'], [19, 40, '#'], [20, 40, 'b'], [21, 40, 'b'], [22, 40, 'b'], [23, 40, 'b'], [24, 40, '#'], [19, 41, '#'], [20, 41, 'w'], [21, 41, 'w'], [22, 41, 'w'], [23, 41, 'w'], [24, 41, '#'], [19, 42, '#'], [20, 42, 'w'], [21, 42, 'w'], [22, 42, 'w'], [23, 42, 'w'], [24, 42, '#'], [19, 43, '#'], [20, 43, 'w'], [21, 43, '#'], [22, 43, 'w'], [23, 43, '#'], [24, 43, 'w']] },
  wianek: { name: 'Wianek',
    colors: { p: 'ff7fb0', P: 'ffc2dc', w: 'ffffff', W: 'e3e6f7', v: 'b98cff', V: 'e0ccff', y: 'ffd93b', g: '3fbf4f' },
    parts: [
      { at: [40, 24], lean: 0, art: `
.###..###..###..###..###.
#pPp##wWw##vVv##wWw##pPp#
#PyP##WyW##VyV##WyW##PyP#
#pPp##wWw##vVv##wWw##pPp#
.###..###..###..###..###.` }] },
  poroze: { name: 'Poroże łosia',
    colors: { a: 'e0c36a', A: 'b8963e' },
    // Wide paddles; they tilt less than the head, or the right one would hang beside the body
    parts: [
      { at: [40, 22], mirror: 'even', slope: 0.2, lean: 0, art: `
.##...##...##.........
#aa#.#aa#.#aa#........
#aa#.#aa#.#aa#..##....
#aa###aa###aa#.#aa#...
#aaaaaaaaaaaaa##aa#...
#Aaaaaaaaaaaaaaaaa#...
.#AAaaaaaaaaaaaaaa#...
..##AAAaaaaaaaaaaaa#..
....####AAAaaaaaaaa#..
........####AAaaaa#...
............##aaa#....
..............#aa#....
..............####....` }] },
  // Only as a picture in outfit-pictures
  astronauta: { name: 'Astronauta', colors: {}, parts: [] }
};

/** @returns {Buffer} 64x64 RGBA picture */
function drawHat({ colors, extra = [], parts, ...single }) {
  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  const put = (x, y, char) => {
    const color = char === '#' ? '000000' : colors[char];
    if (!color) throw new Error(`No color ${char}`);
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) pixels.set([...Buffer.from(color, 'hex'), 255], (y * SIZE + x) * 4);
  };
  for (const { art, mirror, at: [cx, cy], slope = 1 / 3, lean = 0.3 } of parts || [single]) {
    const lines = art.trim().split('\n').map((line) => line.trim());
    if (new Set(lines.map((line) => line.length)).size > 1) throw new Error(`Uneven rows: ${lines.map((line) => line.length)}`);
    // mirror: true repeats the left half around its last column, 'even' puts the middle between two columns
    const rows = lines.map((line) => (mirror ? line + [...line].reverse().slice(mirror === 'even' ? 0 : 1).join('') : line));
    const middle = (rows[0].length - 1) / 2;
    rows.forEach((line, row) => [...line].forEach((char, column) => {
      if (char === '.') return;
      const up = rows.length - 1 - row;
      const x = Math.round(column - middle) + Math.round(up * lean);
      put(cx + x, cy - up + Math.round(x * slope), char);
    }));
  }
  extra.forEach(([x, y, char]) => put(x, y, char));
  return pixels;
}
module.exports = { HATS, drawHat };
