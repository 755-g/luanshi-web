// Painted full-action plates, calibrated to each actor's base pose before packing.
// Draw at a ground contact point, or at the stone/icon centre for rotation.
// No scene or rules dependencies. Call load() once and use draw() with seconds.
(function (root) {
  'use strict';

  // BEGIN PACKED FRONTIER ASSETS
  const manifest = {
    pixelsPerUnit: 2.4,
    gutter: 24,
    atlases: [{"file": "frontier-wild-zones.png", "mask": null, "width": 1877, "height": 803}, {"file": "frontier-beasts.webp", "mask": null, "width": 1992, "height": 1940}, {"file": "frontier-beasts-2.webp", "mask": null, "width": 2020, "height": 2042}, {"file": "frontier-beasts-3.webp", "mask": null, "width": 1963, "height": 823}, {"file": "frontier-facilities-atlas.png", "mask": "frontier-facilities-atlas-mask.png", "width": 1972, "height": 551}, {"file": "frontier-helpers.webp", "mask": "frontier-helpers-mask.png", "width": 2025, "height": 1557}, {"file": "frontier-siege.webp", "mask": "frontier-siege-mask.png", "width": 1758, "height": 1685}, {"file": "frontier-siege-2.webp", "mask": "frontier-siege-2-mask.png", "width": 1949, "height": 1520}, {"file": "frontier-hud-icons.png", "mask": null, "width": 2023, "height": 162}],
    sources: {
      "wolf_idle": {"sha256": "491e25a0d9ad8a68764afacd5e9c7efd66d9dcfcb54778491ae1dc45baf0126e", "grid": [3, 2], "size": [1881, 836]},
      "wolf_run": {"sha256": "c2b8c192c8ba9274bec8afa1eafac2bce4af04515b760fb3d6b9f806c151e98b", "grid": [4, 2], "size": [1882, 836]},
      "wolf_attack": {"sha256": "39af34a9e983d18ba0b7a899532364841c15aa09278c493db302423a4bed9c73", "grid": [4, 2], "size": [1882, 836]},
      "bear_idle": {"sha256": "bbd096e6568338111b6f7f839cb62edcf44141c81fdc6351cea924a6888c9a36", "grid": [3, 2], "size": [2172, 724]},
      "bear_walk": {"sha256": "29f516d896195b39f78d3f5563eb6df2783d8c05446af646892dc7c8947a5b64", "grid": [4, 2], "size": [2170, 725]},
      "bear_attack": {"sha256": "c319a3952d1bc35a5b4751b3c704919e00365067bf3e90b5f737050fe1521eb8", "grid": [4, 2], "size": [1774, 887]},
      "boar_idle": {"sha256": "ca7b5d27eb427d83f10459277af540963a7a369cb27135a0deca619f4374b695", "grid": [3, 2], "size": [1881, 836]},
      "boar_charge": {"sha256": "741c03582e5c5ab75d987ed34adf6ad5857d83208392e84dd5cc2bd6894b2d4c", "grid": [4, 2], "size": [1884, 835]},
      "boar_attack": {"sha256": "65a7d2da413ee09fdfd0fbbd2e99d71923db9a53aab5be0bd28d68f37cdecb77", "grid": [3, 2], "size": [1881, 836]},
      "tiger_idle": {"sha256": "c8e6748749676319ebac3ea483884020293d0a7f9947de698dfaacbef9e4be9b", "grid": [3, 2], "size": [1881, 836]},
      "tiger_run": {"sha256": "32b392a89d3a0497b01713d32c377183b58a12e54a3168ee06f4e867cd1f4232", "grid": [4, 2], "size": [1881, 836]},
      "tiger_attack": {"sha256": "5e6242194fdee4ffa1d2cbafce0eb403e5924e852be4651ec7a974cdf6ff2e94", "grid": [4, 2], "size": [2172, 724]},
      "hunter_idle": {"sha256": "5899921ebc5917ab2124224094922bb10f6dcbc92b0f8d62325ed2eeadbb8b13", "grid": [3, 2], "size": [1536, 1024]},
      "hunter_walk": {"sha256": "1ebb2d19ff75cd155acb3a5d6362ece44c83b19e0398a0bf05e24fb43d22a985", "grid": [4, 2], "size": [1774, 887]},
      "hunter_hunt": {"sha256": "1de7528f4e9b029cc75f759d69a4a97c59292e5d35af4fc1e3120c73ebab3b4d", "grid": [4, 2], "size": [1774, 887]},
      "chef_idle": {"sha256": "00f66557936b13181df81d6637548b35c4ac5d10b3faf580fe300ce1bbdae760", "grid": [3, 2], "size": [1536, 1024]},
      "chef_walk": {"sha256": "1950458b6cc39042e156bc3d99b81f3d5d9cb2b11c26eae71b32969b0d178e5a", "grid": [4, 2], "size": [1774, 887]},
      "chef_cook": {"sha256": "6fe42ec8ae38e7238cae108a40d90149dc8411c738a4545b92272dcaff1e1fb2", "grid": [4, 2], "size": [1774, 887]},
      "ram_move": {"sha256": "ef4ca33e69ccdfb2dba39bf102e7479931f9a392f6c7d31b7b0e245328c45cb2", "grid": [3, 2], "size": [1536, 1024]},
      "ram_attack": {"sha256": "a7512fab38f841d8519f946c21fc8aaf74af451335ad09bbb0a7bf2f90c49ecf", "grid": [4, 2], "size": [1774, 887]},
      "catapult_move": {"sha256": "f93c47317a18a52db75179e6ada860deb164be0929aab738b7eebbd53e4839af", "grid": [3, 2], "size": [1536, 1024]},
      "catapult_fire": {"sha256": "8dbb634b3d5b58fc334aac315ae48f900d48c662fe2218ff05e25efd9471a3a1", "grid": [4, 2], "size": [1774, 887]},
      "wild": {"sha256": "d8334333eecd33413491ea87f387dc77e1e276aaad7061a7d018826be766c87a", "grid": [2, 2], "size": [1263, 1246]},
      "facilities": {"sha256": "11882f4eed0eb7da84b2dde804ccaa0612fbcc894f67d08da14e7bba4ea30f46", "grid": [2, 2], "size": [1297, 1212]},
      "hud": {"sha256": "7e5c6ca67cd92b5f10d1aabf00d00c5a5ff3f12bb6b50fb98f2e6ce51b9a23e8", "grid": [4, 2], "size": [1774, 887]},
      "projectiles": {"sha256": "1ba7113b11485247248d774cd64517c6c42e98b442cfaed78cdccb5fe78425ac", "grid": [2, 2], "size": [1774, 887]},
    },
    actors: {
      "wolf": {"height": 69, "base": "wolf_idle"},
      "bear": {"height": 102, "base": "bear_idle"},
      "boar": {"height": 74, "base": "boar_idle"},
      "tiger": {"height": 87, "base": "tiger_idle"},
      "hunter": {"height": 112, "base": "hunter_idle"},
      "chef": {"height": 106, "base": "chef_idle"},
      "ram": {"height": 132, "base": "ram_move"},
      "catapult": {"height": 155, "base": "catapult_move"},
    },
    sequences: {
      "wolf_idle": {"actor": "wolf", "group": "beasts", "source": "wolf_idle", "count": 6, "fps": 9, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "wolf_run": {"actor": "wolf", "group": "beasts", "source": "wolf_run", "count": 8, "fps": 15, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "wolf_attack": {"actor": "wolf", "group": "beasts", "source": "wolf_attack", "count": 7, "fps": 16, "loop": false, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6]},
      "bear_idle": {"actor": "bear", "group": "beasts", "source": "bear_idle", "count": 6, "fps": 8, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "bear_walk": {"actor": "bear", "group": "beasts", "source": "bear_walk", "count": 8, "fps": 12, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "bear_attack": {"actor": "bear", "group": "beasts", "source": "bear_attack", "count": 8, "fps": 14, "loop": false, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "boar_idle": {"actor": "boar", "group": "beasts", "source": "boar_idle", "count": 6, "fps": 9, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "boar_charge": {"actor": "boar", "group": "beasts", "source": "boar_charge", "count": 8, "fps": 15, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "boar_attack": {"actor": "boar", "group": "beasts", "source": "boar_attack", "count": 6, "fps": 15, "loop": false, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "tiger_idle": {"actor": "tiger", "group": "beasts", "source": "tiger_idle", "count": 6, "fps": 9, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "tiger_run": {"actor": "tiger", "group": "beasts", "source": "tiger_run", "count": 8, "fps": 16, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "tiger_attack": {"actor": "tiger", "group": "beasts", "source": "tiger_attack", "count": 8, "fps": 17, "loop": false, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "hunter_idle": {"actor": "hunter", "group": "helpers", "source": "hunter_idle", "count": 6, "fps": 9, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "hunter_walk": {"actor": "hunter", "group": "helpers", "source": "hunter_walk", "count": 8, "fps": 13, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "hunter_hunt": {"actor": "hunter", "group": "helpers", "source": "hunter_hunt", "count": 8, "fps": 15, "loop": false, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "chef_idle": {"actor": "chef", "group": "helpers", "source": "chef_idle", "count": 6, "fps": 9, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "chef_walk": {"actor": "chef", "group": "helpers", "source": "chef_walk", "count": 8, "fps": 13, "loop": true, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "chef_cook": {"actor": "chef", "group": "helpers", "source": "chef_cook", "count": 8, "fps": 15, "loop": false, "contact": "sole", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "ram_move": {"actor": "ram", "group": "siege", "source": "ram_move", "count": 6, "fps": 12, "loop": true, "contact": "wheel", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "ram_attack": {"actor": "ram", "group": "siege", "source": "ram_attack", "count": 8, "fps": 15, "loop": false, "contact": "wheel", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
      "catapult_move": {"actor": "catapult", "group": "siege", "source": "catapult_move", "count": 6, "fps": 12, "loop": true, "contact": "wheel", "sourceCells": [0, 1, 2, 3, 4, 5]},
      "catapult_fire": {"actor": "catapult", "group": "siege", "source": "catapult_fire", "count": 8, "fps": 15, "loop": false, "contact": "wheel", "sourceCells": [0, 1, 2, 3, 4, 5, 6, 7]},
    },
    statics: {
      "wolf_den": {"group": "wild", "source": "wild", "sourceCell": 0, "contact": "footprint"},
      "bear_den": {"group": "wild", "source": "wild", "sourceCell": 1, "contact": "footprint"},
      "boar_wallow": {"group": "wild", "source": "wild", "sourceCell": 2, "contact": "footprint"},
      "tiger_perch": {"group": "wild", "source": "wild", "sourceCell": 3, "contact": "footprint"},
      "smithy": {"group": "facilities", "source": "facilities", "sourceCell": 0, "contact": "footprint"},
      "larder": {"group": "facilities", "source": "facilities", "sourceCell": 1, "contact": "footprint"},
      "workshop": {"group": "facilities", "source": "facilities", "sourceCell": 2, "contact": "footprint"},
      "buff_max_health": {"group": "hud", "source": "hud", "sourceCell": 0, "contact": "centre"},
      "buff_move_speed": {"group": "hud", "source": "hud", "sourceCell": 1, "contact": "centre"},
      "buff_regeneration": {"group": "hud", "source": "hud", "sourceCell": 2, "contact": "centre"},
      "buff_revival": {"group": "hud", "source": "hud", "sourceCell": 3, "contact": "centre"},
      "coin": {"group": "hud", "source": "hud", "sourceCell": 4, "contact": "centre"},
      "meat": {"group": "hud", "source": "hud", "sourceCell": 5, "contact": "centre"},
      "upgrade_attack": {"group": "hud", "source": "hud", "sourceCell": 6, "contact": "centre"},
      "upgrade_defense": {"group": "hud", "source": "hud", "sourceCell": 7, "contact": "centre"},
      "siege_stone": {"group": "hud", "source": "projectiles", "sourceCell": 0, "contact": "centre"},
      "siege_dust_near": {"group": "hud", "source": "projectiles", "sourceCell": 1, "contact": "centre"},
      "siege_dust_mid": {"group": "hud", "source": "projectiles", "sourceCell": 2, "contact": "centre"},
      "siege_dust_far": {"group": "hud", "source": "projectiles", "sourceCell": 3, "contact": "centre"},
    },
    cels: {
      "wolf_idle": [
        {"atlas": 3, "crop": [1255, 0, 316, 213], "origin": [149, 187]},
        {"atlas": 3, "crop": [0, 0, 315, 216], "origin": [148, 191]},
        {"atlas": 2, "crop": [965, 1816, 316, 220], "origin": [150, 195]},
        {"atlas": 3, "crop": [315, 0, 316, 215], "origin": [149, 190]},
        {"atlas": 3, "crop": [0, 216, 316, 211], "origin": [148, 185]},
        {"atlas": 3, "crop": [316, 216, 317, 209], "origin": [149, 184]},
      ],
      "wolf_run": [
        {"atlas": 3, "crop": [631, 0, 326, 215], "origin": [155, 189]},
        {"atlas": 3, "crop": [951, 216, 304, 208], "origin": [143, 182]},
        {"atlas": 3, "crop": [1021, 427, 297, 196], "origin": [140, 171]},
        {"atlas": 3, "crop": [1571, 0, 315, 212], "origin": [153, 186]},
        {"atlas": 3, "crop": [1318, 427, 331, 196], "origin": [168, 171]},
        {"atlas": 3, "crop": [1255, 216, 324, 207], "origin": [156, 182]},
        {"atlas": 3, "crop": [1579, 216, 314, 207], "origin": [150, 182]},
        {"atlas": 3, "crop": [633, 216, 318, 209], "origin": [151, 183]},
      ],
      "wolf_attack": [
        {"atlas": 3, "crop": [957, 0, 298, 215], "origin": [144, 190]},
        {"atlas": 3, "crop": [328, 631, 298, 181], "origin": [150, 156]},
        {"atlas": 3, "crop": [626, 631, 316, 179], "origin": [159, 154]},
        {"atlas": 3, "crop": [350, 427, 337, 200], "origin": [168, 174]},
        {"atlas": 3, "crop": [687, 427, 334, 197], "origin": [164, 171]},
        {"atlas": 3, "crop": [0, 631, 328, 192], "origin": [173, 166]},
        {"atlas": 3, "crop": [1649, 427, 314, 194], "origin": [151, 168]},
      ],
      "bear_idle": [
        {"atlas": 1, "crop": [0, 1352, 409, 294], "origin": [186, 269]},
        {"atlas": 1, "crop": [409, 1352, 409, 294], "origin": [187, 268]},
        {"atlas": 1, "crop": [1550, 427, 409, 299], "origin": [187, 273]},
        {"atlas": 1, "crop": [1145, 753, 409, 296], "origin": [187, 271]},
        {"atlas": 1, "crop": [1255, 1646, 409, 293], "origin": [186, 268]},
        {"atlas": 2, "crop": [0, 0, 409, 293], "origin": [186, 268]},
      ],
      "bear_walk": [
        {"atlas": 1, "crop": [1554, 753, 438, 295], "origin": [213, 269]},
        {"atlas": 1, "crop": [571, 1056, 431, 295], "origin": [205, 269]},
        {"atlas": 1, "crop": [1002, 1056, 437, 295], "origin": [212, 269]},
        {"atlas": 1, "crop": [1439, 1056, 436, 295], "origin": [211, 269]},
        {"atlas": 1, "crop": [818, 1352, 439, 294], "origin": [213, 268]},
        {"atlas": 1, "crop": [1257, 1352, 432, 294], "origin": [204, 268]},
        {"atlas": 1, "crop": [0, 1646, 438, 294], "origin": [209, 268]},
        {"atlas": 1, "crop": [438, 1646, 436, 294], "origin": [209, 268]},
      ],
      "bear_attack": [
        {"atlas": 1, "crop": [874, 1646, 381, 294], "origin": [177, 268]},
        {"atlas": 1, "crop": [1186, 427, 364, 308], "origin": [172, 282]},
        {"atlas": 1, "crop": [326, 0, 331, 395], "origin": [174, 369]},
        {"atlas": 1, "crop": [0, 0, 326, 427], "origin": [151, 402]},
        {"atlas": 1, "crop": [657, 0, 392, 375], "origin": [202, 350]},
        {"atlas": 2, "crop": [409, 0, 386, 293], "origin": [185, 267]},
        {"atlas": 2, "crop": [1638, 0, 382, 280], "origin": [185, 254]},
        {"atlas": 2, "crop": [795, 0, 387, 292], "origin": [176, 266]},
      ],
      "boar_idle": [
        {"atlas": 2, "crop": [660, 1589, 327, 226], "origin": [157, 201]},
        {"atlas": 2, "crop": [987, 1589, 327, 226], "origin": [157, 201]},
        {"atlas": 2, "crop": [1646, 1348, 327, 227], "origin": [157, 202]},
        {"atlas": 2, "crop": [1314, 1589, 327, 226], "origin": [157, 201]},
        {"atlas": 2, "crop": [1641, 1589, 327, 226], "origin": [157, 201]},
        {"atlas": 2, "crop": [322, 1816, 326, 225], "origin": [156, 200]},
      ],
      "boar_charge": [
        {"atlas": 2, "crop": [0, 1589, 327, 227], "origin": [164, 201]},
        {"atlas": 2, "crop": [648, 1816, 317, 221], "origin": [155, 195]},
        {"atlas": 2, "crop": [1281, 1816, 339, 219], "origin": [171, 194]},
        {"atlas": 3, "crop": [0, 427, 350, 204], "origin": [178, 179]},
        {"atlas": 2, "crop": [1620, 1816, 349, 219], "origin": [179, 193]},
        {"atlas": 2, "crop": [664, 1348, 331, 229], "origin": [161, 204]},
        {"atlas": 2, "crop": [0, 1816, 322, 226], "origin": [157, 200]},
        {"atlas": 2, "crop": [995, 1348, 323, 228], "origin": [156, 203]},
      ],
      "boar_attack": [
        {"atlas": 2, "crop": [327, 1589, 333, 227], "origin": [155, 202]},
        {"atlas": 2, "crop": [1318, 1348, 328, 228], "origin": [155, 203]},
        {"atlas": 2, "crop": [330, 1348, 334, 233], "origin": [165, 208]},
        {"atlas": 2, "crop": [1434, 1091, 331, 242], "origin": [159, 217]},
        {"atlas": 2, "crop": [1692, 834, 320, 243], "origin": [146, 218]},
        {"atlas": 2, "crop": [0, 1348, 330, 241], "origin": [157, 216]},
      ],
      "tiger_idle": [
        {"atlas": 2, "crop": [1424, 571, 424, 258], "origin": [227, 233]},
        {"atlas": 2, "crop": [0, 834, 426, 257], "origin": [229, 232]},
        {"atlas": 2, "crop": [426, 834, 422, 257], "origin": [222, 232]},
        {"atlas": 2, "crop": [848, 834, 421, 257], "origin": [219, 232]},
        {"atlas": 2, "crop": [1269, 834, 423, 257], "origin": [224, 232]},
        {"atlas": 2, "crop": [0, 1091, 420, 257], "origin": [223, 232]},
      ],
      "tiger_run": [
        {"atlas": 2, "crop": [464, 571, 424, 259], "origin": [230, 233]},
        {"atlas": 2, "crop": [878, 293, 425, 269], "origin": [218, 243]},
        {"atlas": 2, "crop": [446, 293, 432, 274], "origin": [229, 249]},
        {"atlas": 2, "crop": [420, 1091, 482, 256], "origin": [255, 230]},
        {"atlas": 2, "crop": [0, 571, 464, 263], "origin": [250, 238]},
        {"atlas": 2, "crop": [1182, 0, 456, 286], "origin": [246, 260]},
        {"atlas": 2, "crop": [0, 293, 446, 278], "origin": [236, 253]},
        {"atlas": 2, "crop": [1303, 293, 433, 267], "origin": [238, 241]},
      ],
      "tiger_attack": [
        {"atlas": 2, "crop": [888, 571, 536, 259], "origin": [306, 233]},
        {"atlas": 2, "crop": [902, 1091, 532, 249], "origin": [282, 223]},
        {"atlas": 1, "crop": [643, 427, 543, 309], "origin": [288, 283]},
        {"atlas": 1, "crop": [0, 427, 643, 326], "origin": [349, 300]},
        {"atlas": 1, "crop": [1049, 0, 641, 333], "origin": [348, 307]},
        {"atlas": 1, "crop": [0, 753, 589, 303], "origin": [346, 278]},
        {"atlas": 1, "crop": [0, 1056, 571, 296], "origin": [305, 270]},
        {"atlas": 1, "crop": [589, 753, 556, 301], "origin": [290, 275]},
      ],
      "hunter_idle": [
        {"atlas": 5, "crop": [245, 0, 182, 318], "origin": [97, 293]},
        {"atlas": 5, "crop": [834, 0, 182, 317], "origin": [97, 292]},
        {"atlas": 5, "crop": [427, 0, 182, 318], "origin": [97, 293]},
        {"atlas": 5, "crop": [1016, 0, 182, 317], "origin": [97, 292]},
        {"atlas": 5, "crop": [1198, 0, 182, 317], "origin": [97, 292]},
        {"atlas": 5, "crop": [1380, 0, 182, 317], "origin": [97, 292]},
      ],
      "hunter_walk": [
        {"atlas": 5, "crop": [1562, 0, 241, 317], "origin": [124, 292]},
        {"atlas": 5, "crop": [405, 638, 215, 311], "origin": [118, 285]},
        {"atlas": 5, "crop": [0, 638, 193, 312], "origin": [104, 287]},
        {"atlas": 5, "crop": [1344, 321, 235, 314], "origin": [110, 289]},
        {"atlas": 5, "crop": [1579, 321, 249, 314], "origin": [124, 289]},
        {"atlas": 5, "crop": [193, 638, 212, 312], "origin": [116, 287]},
        {"atlas": 5, "crop": [1828, 321, 197, 314], "origin": [109, 289]},
        {"atlas": 5, "crop": [609, 0, 225, 318], "origin": [114, 293]},
      ],
      "hunter_hunt": [
        {"atlas": 5, "crop": [1803, 0, 211, 317], "origin": [109, 292]},
        {"atlas": 5, "crop": [0, 321, 206, 317], "origin": [95, 292]},
        {"atlas": 5, "crop": [206, 321, 229, 317], "origin": [103, 292]},
        {"atlas": 5, "crop": [0, 0, 245, 321], "origin": [105, 296]},
        {"atlas": 5, "crop": [435, 321, 253, 317], "origin": [123, 292]},
        {"atlas": 5, "crop": [688, 321, 229, 317], "origin": [106, 292]},
        {"atlas": 5, "crop": [917, 321, 213, 317], "origin": [96, 292]},
        {"atlas": 5, "crop": [1130, 321, 214, 317], "origin": [111, 292]},
      ],
      "chef_idle": [
        {"atlas": 5, "crop": [865, 950, 221, 303], "origin": [100, 278]},
        {"atlas": 5, "crop": [1086, 950, 223, 303], "origin": [102, 278]},
        {"atlas": 5, "crop": [1309, 950, 226, 303], "origin": [105, 278]},
        {"atlas": 5, "crop": [620, 638, 229, 304], "origin": [107, 278]},
        {"atlas": 5, "crop": [849, 638, 233, 304], "origin": [111, 278]},
        {"atlas": 5, "crop": [1082, 638, 239, 304], "origin": [117, 278]},
      ],
      "chef_walk": [
        {"atlas": 5, "crop": [1321, 638, 212, 304], "origin": [99, 279]},
        {"atlas": 5, "crop": [1076, 1254, 211, 299], "origin": [97, 273]},
        {"atlas": 5, "crop": [423, 1254, 217, 301], "origin": [104, 276]},
        {"atlas": 5, "crop": [1287, 1254, 230, 299], "origin": [118, 273]},
        {"atlas": 5, "crop": [640, 1254, 218, 301], "origin": [108, 275]},
        {"atlas": 5, "crop": [858, 1254, 218, 301], "origin": [108, 276]},
        {"atlas": 5, "crop": [216, 1254, 207, 302], "origin": [96, 276]},
        {"atlas": 5, "crop": [1533, 638, 207, 304], "origin": [96, 279]},
      ],
      "chef_cook": [
        {"atlas": 5, "crop": [1740, 638, 220, 304], "origin": [101, 279]},
        {"atlas": 5, "crop": [0, 950, 211, 304], "origin": [100, 279]},
        {"atlas": 5, "crop": [211, 950, 211, 304], "origin": [102, 279]},
        {"atlas": 5, "crop": [422, 950, 221, 304], "origin": [104, 279]},
        {"atlas": 5, "crop": [1535, 950, 228, 303], "origin": [105, 278]},
        {"atlas": 5, "crop": [643, 950, 222, 304], "origin": [100, 278]},
        {"atlas": 5, "crop": [1763, 950, 223, 303], "origin": [106, 278]},
        {"atlas": 5, "crop": [0, 1254, 216, 303], "origin": [105, 278]},
      ],
      "ram_move": [
        {"atlas": 7, "crop": [367, 787, 395, 366], "origin": [148, 341]},
        {"atlas": 7, "crop": [762, 787, 395, 366], "origin": [148, 341]},
        {"atlas": 7, "crop": [1157, 787, 396, 366], "origin": [148, 341]},
        {"atlas": 7, "crop": [1553, 787, 396, 366], "origin": [148, 341]},
        {"atlas": 7, "crop": [0, 1154, 396, 366], "origin": [148, 341]},
        {"atlas": 7, "crop": [396, 1154, 396, 366], "origin": [148, 341]},
      ],
      "ram_attack": [
        {"atlas": 7, "crop": [1149, 0, 379, 367], "origin": [145, 342]},
        {"atlas": 7, "crop": [1528, 0, 368, 367], "origin": [144, 341]},
        {"atlas": 7, "crop": [0, 420, 368, 367], "origin": [146, 342]},
        {"atlas": 7, "crop": [368, 420, 368, 367], "origin": [144, 341]},
        {"atlas": 7, "crop": [736, 420, 403, 367], "origin": [144, 341]},
        {"atlas": 7, "crop": [1139, 420, 413, 367], "origin": [144, 341]},
        {"atlas": 7, "crop": [1552, 420, 367, 367], "origin": [144, 341]},
        {"atlas": 7, "crop": [0, 787, 367, 367], "origin": [144, 341]},
      ],
      "catapult_move": [
        {"atlas": 6, "crop": [1125, 0, 586, 421], "origin": [210, 395]},
        {"atlas": 6, "crop": [0, 1265, 586, 420], "origin": [211, 395]},
        {"atlas": 6, "crop": [539, 0, 586, 422], "origin": [211, 396]},
        {"atlas": 6, "crop": [586, 1265, 586, 420], "origin": [211, 395]},
        {"atlas": 6, "crop": [1172, 1265, 586, 420], "origin": [211, 395]},
        {"atlas": 7, "crop": [0, 0, 586, 420], "origin": [212, 395]},
      ],
      "catapult_fire": [
        {"atlas": 6, "crop": [0, 0, 539, 423], "origin": [202, 397]},
        {"atlas": 6, "crop": [0, 423, 539, 421], "origin": [203, 395]},
        {"atlas": 6, "crop": [539, 423, 544, 421], "origin": [204, 395]},
        {"atlas": 6, "crop": [1083, 423, 532, 421], "origin": [204, 395]},
        {"atlas": 6, "crop": [0, 844, 561, 421], "origin": [202, 395]},
        {"atlas": 7, "crop": [586, 0, 563, 419], "origin": [202, 393]},
        {"atlas": 6, "crop": [561, 844, 518, 421], "origin": [202, 395]},
        {"atlas": 6, "crop": [1079, 844, 532, 421], "origin": [203, 395]},
      ],
      "wolf_den": [
        {"atlas": 0, "crop": [0, 435, 562, 368], "origin": [272, 342]},
      ],
      "bear_den": [
        {"atlas": 0, "crop": [0, 0, 650, 435], "origin": [310, 410]},
      ],
      "boar_wallow": [
        {"atlas": 0, "crop": [1284, 0, 593, 390], "origin": [290, 364]},
      ],
      "tiger_perch": [
        {"atlas": 0, "crop": [650, 0, 634, 420], "origin": [322, 395]},
      ],
      "smithy": [
        {"atlas": 4, "crop": [1334, 0, 638, 490], "origin": [283, 464]},
      ],
      "larder": [
        {"atlas": 4, "crop": [0, 0, 643, 551], "origin": [286, 525]},
      ],
      "workshop": [
        {"atlas": 4, "crop": [643, 0, 691, 530], "origin": [302, 505]},
      ],
      "buff_max_health": [
        {"atlas": 8, "crop": [1513, 0, 130, 125], "origin": [64, 62]},
      ],
      "buff_move_speed": [
        {"atlas": 8, "crop": [1383, 0, 130, 126], "origin": [64, 62]},
      ],
      "buff_regeneration": [
        {"atlas": 8, "crop": [1643, 0, 130, 122], "origin": [64, 60]},
      ],
      "buff_revival": [
        {"atlas": 8, "crop": [230, 0, 130, 153], "origin": [64, 76]},
      ],
      "coin": [
        {"atlas": 8, "crop": [1773, 0, 125, 116], "origin": [62, 58]},
      ],
      "meat": [
        {"atlas": 8, "crop": [1898, 0, 125, 109], "origin": [62, 54]},
      ],
      "upgrade_attack": [
        {"atlas": 8, "crop": [636, 0, 130, 133], "origin": [64, 66]},
      ],
      "upgrade_defense": [
        {"atlas": 8, "crop": [1253, 0, 130, 128], "origin": [64, 64]},
      ],
      "siege_stone": [
        {"atlas": 8, "crop": [766, 0, 173, 129], "origin": [86, 64]},
      ],
      "siege_dust_near": [
        {"atlas": 8, "crop": [0, 0, 230, 162], "origin": [114, 80]},
      ],
      "siege_dust_mid": [
        {"atlas": 8, "crop": [360, 0, 276, 148], "origin": [137, 74]},
      ],
      "siege_dust_far": [
        {"atlas": 8, "crop": [939, 0, 314, 129], "origin": [156, 64]},
      ],
    },
  };
  // END PACKED FRONTIER ASSETS

  const palette = {
    ally: '#69b491',
    enemy: '#c16555',
    third: '#5b506d',
    fourth: '#d3a555',
  };

  function frameAt(key, seconds = 0) {
    const sequence = manifest.sequences[key];
    if (!sequence) return 0;
    const tick = Math.floor(Math.max(0, seconds) * sequence.fps);
    return sequence.loop ? tick % sequence.count : Math.min(tick, sequence.count - 1);
  }

  function create({ baseUrl = './frontier-strategy/art/' } = {}) {
    let pages;
    let pending;
    const cache = new Map();
    let cachedPixels = 0;

    function image(file) {
      const art = new Image();
      art.src = baseUrl + file;
      return art.decode().then(() => art);
    }

    function load() {
      if (pending) return pending;
      pending = Promise.all(manifest.atlases.map(async atlas => {
        const [art, mask] = await Promise.all([image(atlas.file), atlas.mask && image(atlas.mask)]);
        return { art, mask };
      })).then(loaded => { pages = loaded; }).catch(error => {
        pending = undefined;
        throw error;
      });
      return pending;
    }

    function surface(width, height) {
      const layer = document.createElement('canvas');
      layer.width = width;
      layer.height = height;
      return layer.getContext('2d');
    }

    function tintCel(key, index, cel, page, side) {
      const id = key + ':' + index + ':' + side;
      if (cache.has(id)) {
        const sprite = cache.get(id);
        cache.delete(id);
        cache.set(id, sprite);
        return sprite;
      }
      const [x, y, width, height] = cel.crop;
      const tint = surface(width, height);
      tint.fillStyle = palette[side];
      tint.fillRect(0, 0, width, height);
      tint.globalCompositeOperation = 'multiply';
      tint.drawImage(page.mask, x, y, width, height, 0, 0, width, height);
      tint.globalCompositeOperation = 'destination-in';
      tint.drawImage(page.mask, x, y, width, height, 0, 0, width, height);

      const sprite = surface(width, height);
      sprite.drawImage(page.art, x, y, width, height, 0, 0, width, height);
      sprite.globalCompositeOperation = 'source-atop';
      sprite.drawImage(tint.canvas, 0, 0);
      cache.set(id, sprite.canvas);
      cachedPixels += width * height;
      while (cachedPixels > 5_000_000 && cache.size > 1) {
        const [oldKey, oldSprite] = cache.entries().next().value;
        cache.delete(oldKey);
        cachedPixels -= oldSprite.width * oldSprite.height;
      }
      return sprite.canvas;
    }

    function drawFrame(ctx, key, index, x, y, { side, facing = 1, scale = 1, angle = 0 } = {}) {
      const cel = manifest.cels[key]?.[index];
      const page = cel && pages?.[cel.atlas];
      if (!page) return false;
      const [sx, sy, w, h] = cel.crop;
      const [ox, oy] = cel.origin;
      const unit = scale / manifest.pixelsPerUnit;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(facing < 0 ? -unit : unit, unit);
      if (page.mask && Object.hasOwn(palette, side)) {
        ctx.drawImage(tintCel(key, index, cel, page, side), -ox, -oy);
      } else {
        ctx.drawImage(page.art, sx, sy, w, h, -ox, -oy, w, h);
      }
      ctx.restore();
      return true;
    }

    function draw(ctx, key, seconds, x, y, style) {
      return drawFrame(ctx, key, frameAt(key, seconds), x, y, style);
    }

    return { load, draw, drawFrame, get ready() { return !!pages; } };
  }

  const api = { manifest, frameAt, create, palette };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SkirmishFrontierAssets = api;
})(globalThis);
