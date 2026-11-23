"""Declarative orthogonal layout specs (Options A, B, C) for Thanh Phong Thon Pixel-HD."""

from __future__ import annotations

from typing import Any

# Note on Scene016 net-0-degree rotation offsets (world_rot_z cancellation):
# - Building_wood_house_01 (MartialHall, Scene016 rot=90): yaw=90.0 -> net 180 (front stairs straight South)
# - Building_wood_house_01a (Tavern, Scene016 rot=0): yaw=0.0 -> net 0 (front stairs & banner straight South)
# - House_01_w (Clinic, Scene016 rot=-41.88): yaw=41.88 -> net 0 (gable E-W, porch straight South)
# - 03 Object_shed_01 (ForgeShed, Scene016 rot=138.93): yaw=41.07 -> net 180 (open roof straight South)
# - 03 Furniture_blacksmith_01 (ForgeChimney, Scene016 rot=90): yaw=90.0 -> net 180 (hearth opening straight South)

YAW_MARTIAL_SOUTH = 90.0
YAW_TAVERN_SOUTH = 0.0
YAW_CLINIC_SOUTH = 41.88
YAW_FORGE_SHED_SOUTH = 41.07
YAW_FORGE_HEARTH_SOUTH = 90.0


def _fence_line_x(prefix: str, xs: list[float], y: float) -> list[tuple[str, float, float, float]]:
    return [(f"{prefix}_{i}", x, y, 0.0) for i, x in enumerate(xs)]


def _fence_line_y(prefix: str, x: float, ys: list[float]) -> list[tuple[str, float, float, float]]:
    return [(f"{prefix}_{i}", x, y, 90.0) for i, y in enumerate(ys)]


def _stone_walk_y(oi_cycle: tuple[int, ...], x: float, y0: float, y1: float, step: float, scale: float = 0.56) -> list[tuple[int, float, float, float, float]]:
    pts: list[tuple[int, float, float, float, float]] = []
    y = y0
    idx = 0
    while y <= y1 + 1e-3:
        pts.append((oi_cycle[idx % len(oi_cycle)], x, y, 0.0, scale))
        y += step
        idx += 1
    return pts


def _stone_walk_x(oi_cycle: tuple[int, ...], x0: float, x1: float, y: float, step: float, scale: float = 0.56) -> list[tuple[int, float, float, float, float]]:
    pts: list[tuple[int, float, float, float, float]] = []
    x = x0
    idx = 0
    while x <= x1 + 1e-3:
        pts.append((oi_cycle[idx % len(oi_cycle)], x, y, 90.0, scale))
        x += step
        idx += 1
    return pts


LAYOUTS: dict[str, dict[str, Any]] = {
    "A": {
        "id": "A",
        "title": "A. Pho Thon Ven Suoi (Main Street)",
        "out_name": "map_tpt_layout_A_main_street.png",
        "terrain": {
            "brook_x": 1850.0,
            "brook_half_w": 48,
            "brook_amp": 16.0,
            "dirt_rects": [
                (170, 640, 1980, 735, 16),   # East-West Main Street straight across bridge
                (925, 0, 1075, 1280, 10),    # North-South Gate Axis
                (770, 565, 1230, 780, 26),   # Central Crossroads Square
                (340, 445, 440, 650, 10),    # Y Quan doorway avenue
                (1445, 515, 1555, 650, 10),  # Tuu Quan doorway avenue
                (235, 730, 540, 890, 18),    # Lo Ren workshop shoulder
                (1210, 730, 1625, 925, 22),  # Dich Tram Nam Mon turnout bay
            ],
            "stone_rects": [
                (820, 400, 1180, 525, 18),   # Vo Quan training forecourt
                (305, 435, 485, 505, 12),    # Y Quan porch apron
                (1335, 515, 1685, 605, 16),  # Tuu Quan veranda terrace
                (820, 595, 1180, 750, 20),   # Crossroads market paving
                (1245, 775, 1575, 900, 18),  # Dich Tram relay pad
            ],
        },
        "bridge": {"cx": 1850.0, "cy": 686.0, "span_m": 4.8, "depth_m": 2.4},
        "deck_px": (1725.0, 686.0),
        "gate_px": (1000.0, 985.0),
        "martial": (1000.0, 275.0, 0.84),
        "clinic": (390.0, 345.0, 0.58),
        "forge_shed": (285.0, 815.0, 1.05),
        "forge_hearth": (455.0, 812.0, 1.15),
        "tavern": (1515.0, 345.0, 0.80),
        "stall": (815.0, 610.0),
        "fences": (
            _fence_line_x("FW", [185.0, 340.0, 495.0, 650.0, 785.0], 985.0)
            + _fence_line_x("FE", [1215.0, 1370.0, 1525.0, 1680.0], 985.0)
            + _fence_line_y("FL_S", 112.0, [795.0, 875.0, 955.0])
            + _fence_line_y("FL_N", 112.0, [440.0, 520.0, 600.0])
        ),
        "props": [
            ("ed19", "ClinicJarA", (445.0, 482.0), 0.0, 2.0),
            ("ed19", "ClinicJarB", (468.0, 488.0), 90.0, 1.8),
            ("pf_barrels_01", "ForgeBarrels", (525.0, 855.0), 0.0, 0.72),
            ("ed_a05", "ForgeCrate", (395.0, 868.0), 0.0, 1.8),
            ("pf_barrels_01", "TavernBarrels", (1340.0, 545.0), 0.0, 0.78),
            ("ed076", "TavernTableA", (1435.0, 565.0), 0.0, 0.70),
            ("ed076", "TavernTableB", (1600.0, 565.0), 0.0, 0.70),
            ("ed071", "TavernWineJar", (1395.0, 558.0), 0.0, 1.8),
            ("ed016", "LanternGateW", (910.0, 1022.0), 0.0, 0.90),
            ("ed016", "LanternGateE", (1090.0, 1022.0), 0.0, 0.90),
            ("ed_a32", "RelayMilestone", (1235.0, 785.0), 0.0, 1.25),
            ("ed016", "LanternRelay", (1285.0, 792.0), 0.0, 0.90),
            ("ed_a05", "RelayCrateA", (1570.0, 850.0), 0.0, 2.1),
            ("ed_a05", "RelayCrateB", (1598.0, 866.0), 90.0, 1.8),
            ("ed_a05", "MarketCrate", (752.0, 616.0), 0.0, 1.7),
        ],
        "clinic_shelf": (320.0, 478.0, 0.0, 0.92),
        "stepstones": (
            _stone_walk_y((682, 683), 1000.0, 785.0, 1185.0, 68.0, 0.56)
            + _stone_walk_y((684, 687), 1000.0, 415.0, 575.0, 62.0, 0.54)
            + _stone_walk_y((682, 683), 390.0, 495.0, 645.0, 55.0, 0.52)
            + _stone_walk_x((684, 687), 1250.0, 1650.0, 688.0, 95.0, 0.54)
        ),
        "creek_rocks": [(327, 1790.0, 320.0, 0.62), (329, 1785.0, 910.0, 0.60), (331, 1935.0, 470.0, 0.66), (327, 1930.0, 1040.0, 0.64)],
        "bamboo": [(599, 85.0, 160.0, 0.68), (600, 145.0, 125.0, 0.62), (599, 650.0, 130.0, 0.66), (600, 1340.0, 140.0, 0.68), (599, 1890.0, 250.0, 0.68), (600, 1925.0, 1000.0, 0.66)],
        "green_trees": [(185, 95.0, 255.0, 0.84), (228, 70.0, 505.0, 0.78), (190, 95.0, 1095.0, 0.80), (232, 640.0, 1110.0, 0.76), (185, 1675.0, 1105.0, 0.82), (778, 520.0, 175.0, 0.82), (782, 1735.0, 185.0, 0.80), (779, 1320.0, 1105.0, 0.78)],
        "blossoms": [(775, 1235.0, 315.0, 0.60), (247, 585.0, 225.0, 0.58), (775, 1935.0, 865.0, 0.56)],
        "detail_cx": 1000,
        "chars": [
            {"pack_id": "mob_moc_nhan_za001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 940, "foot_y": 468, "rx": 14, "ry": 6},
            {"pack_id": "mob_dong_nhan_za001", "action": "idle", "dir": "south-west", "frame": 0, "cx": 1060, "foot_y": 468, "rx": 14, "ry": 6},
            {"pack_id": "vo_mon_nu_dd001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 925, "foot_y": 692, "rx": 13, "ry": 6},
            {"pack_id": "vo_mon_nam_ba026", "action": "idle", "dir": "south-east", "frame": 0, "cx": 1000, "foot_y": 700, "rx": 14, "ry": 6},
            {"pack_id": "mob_son_tac_bc003", "action": "idle", "dir": "south-west", "frame": 0, "cx": 1095, "foot_y": 688, "rx": 14, "ry": 6},
            {"pack_id": "prop_tieu_xa", "action": "idle", "dir": "east", "frame": 0, "cx": 1435, "foot_y": 858, "rx": 36, "ry": 14},
        ],
    },
    "B": {
        "id": "B",
        "title": "B. San Dinh Chu U (Structured U-Courtyard)",
        "out_name": "map_tpt_layout_B_courtyard_u.png",
        "terrain": {
            "brook_x": 1875.0,
            "brook_half_w": 46,
            "brook_amp": 12.0,
            "dirt_rects": [
                (695, 455, 1305, 845, 22),   # Structured central rectangular San Dinh courtyard
                (925, 0, 1075, 1280, 10),    # North-South Gate Axis
                (390, 445, 720, 520, 12),    # NW Clinic connector road
                (320, 735, 720, 815, 12),    # SW Forge connector road
                (1285, 595, 1980, 685, 12),  # East Tavern + Creek Bridge road
                (1265, 745, 1650, 915, 20),  # SE Relay turnout bay
            ],
            "stone_rects": [
                (820, 395, 1180, 515, 16),   # Vo Quan symmetrical forecourt
                (765, 535, 1235, 770, 18),   # Central San Dinh paved square
                (1355, 515, 1705, 600, 14),  # Tuu Quan patio apron
                (275, 445, 465, 505, 10),    # Y Quan porch apron
                (370, 725, 550, 800, 10),    # Lo Ren hearth pad
                (1300, 775, 1595, 895, 16),  # Relay hitching pad
            ],
        },
        "bridge": {"cx": 1875.0, "cy": 642.0, "span_m": 4.6, "depth_m": 2.4},
        "deck_px": (1755.0, 642.0),
        "gate_px": (1000.0, 985.0),
        "martial": (1000.0, 275.0, 0.84),
        "clinic": (360.0, 355.0, 0.58),
        "forge_shed": (285.0, 740.0, 1.05),
        "forge_hearth": (450.0, 735.0, 1.15),
        "tavern": (1535.0, 365.0, 0.80),
        "stall": (785.0, 565.0),
        "fences": (
            _fence_line_x("FW", [185.0, 340.0, 495.0, 650.0, 785.0], 985.0)
            + _fence_line_x("FE", [1215.0, 1370.0, 1525.0, 1680.0], 985.0)
            + _fence_line_y("FL_W", 112.0, [430.0, 510.0, 590.0, 670.0, 750.0, 830.0, 910.0])
        ),
        "props": [
            ("ed19", "ClinicJarA", (440.0, 470.0), 0.0, 2.0),
            ("ed19", "ClinicJarB", (462.0, 476.0), 90.0, 1.8),
            ("pf_barrels_01", "ForgeBarrels", (525.0, 775.0), 0.0, 0.72),
            ("ed_a05", "ForgeCrate", (395.0, 785.0), 0.0, 1.8),
            ("pf_barrels_01", "TavernBarrels", (1360.0, 555.0), 0.0, 0.78),
            ("ed076", "TavernTableA", (1460.0, 575.0), 0.0, 0.70),
            ("ed076", "TavernTableB", (1625.0, 575.0), 0.0, 0.70),
            ("ed071", "TavernWineJar", (1415.0, 568.0), 0.0, 1.8),
            ("ed016", "LanternGateW", (910.0, 1022.0), 0.0, 0.90),
            ("ed016", "LanternGateE", (1090.0, 1022.0), 0.0, 0.90),
            ("ed_a32", "RelayMilestone", (1265.0, 775.0), 0.0, 1.25),
            ("ed016", "LanternRelay", (1315.0, 782.0), 0.0, 0.90),
            ("ed_a05", "RelayCrateA", (1615.0, 845.0), 0.0, 2.1),
            ("ed_a05", "RelayCrateB", (1645.0, 862.0), 90.0, 1.8),
            ("ed_a05", "MarketCrate", (720.0, 572.0), 0.0, 1.7),
        ],
        "clinic_shelf": (290.0, 466.0, 0.0, 0.92),
        "stepstones": (
            _stone_walk_y((682, 683), 1000.0, 775.0, 1185.0, 68.0, 0.56)
            + _stone_walk_y((684, 687), 1000.0, 415.0, 525.0, 56.0, 0.54)
            + _stone_walk_x((682, 683), 555.0, 765.0, 650.0, 95.0, 0.54)
            + _stone_walk_x((684, 687), 1235.0, 1690.0, 642.0, 95.0, 0.54)
        ),
        "creek_rocks": [(327, 1810.0, 290.0, 0.62), (329, 1805.0, 880.0, 0.60), (331, 1945.0, 460.0, 0.64), (327, 1940.0, 1020.0, 0.62)],
        "bamboo": [(599, 85.0, 160.0, 0.68), (600, 145.0, 125.0, 0.62), (599, 650.0, 130.0, 0.66), (600, 1350.0, 130.0, 0.66), (599, 1900.0, 240.0, 0.68), (600, 1930.0, 995.0, 0.66)],
        "green_trees": [(185, 95.0, 255.0, 0.84), (228, 70.0, 560.0, 0.78), (190, 95.0, 1095.0, 0.80), (232, 640.0, 1110.0, 0.76), (185, 1685.0, 1105.0, 0.82), (778, 495.0, 175.0, 0.82), (782, 1755.0, 185.0, 0.80), (779, 1345.0, 1105.0, 0.78)],
        "blossoms": [(775, 735.0, 295.0, 0.58), (247, 1265.0, 295.0, 0.58), (775, 1935.0, 835.0, 0.56)],
        "detail_cx": 1000,
        "chars": [
            {"pack_id": "mob_moc_nhan_za001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 940, "foot_y": 448, "rx": 14, "ry": 6},
            {"pack_id": "mob_dong_nhan_za001", "action": "idle", "dir": "south-west", "frame": 0, "cx": 1060, "foot_y": 448, "rx": 14, "ry": 6},
            {"pack_id": "vo_mon_nu_dd001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 925, "foot_y": 668, "rx": 13, "ry": 6},
            {"pack_id": "vo_mon_nam_ba026", "action": "idle", "dir": "south-east", "frame": 0, "cx": 1000, "foot_y": 676, "rx": 14, "ry": 6},
            {"pack_id": "mob_son_tac_bc003", "action": "idle", "dir": "south-west", "frame": 0, "cx": 1095, "foot_y": 664, "rx": 14, "ry": 6},
            {"pack_id": "prop_tieu_xa", "action": "idle", "dir": "south-east", "frame": 0, "cx": 1475, "foot_y": 845, "rx": 36, "ry": 14},
        ],
    },
    "C": {
        "id": "C",
        "title": "C. Thon Hai Bo Suoi (Split-Brook Bridge Village)",
        "out_name": "map_tpt_layout_C_twin_bank.png",
        "terrain": {
            "brook_x": 1275.0,
            "brook_half_w": 52,
            "brook_amp": 22.0,
            "dirt_rects": [
                (665, 0, 805, 1280, 10),     # West Bank Gate-to-Martial Axis
                (470, 520, 990, 775, 22),    # West Bank Central Village Plaza
                (235, 435, 500, 620, 12),    # Y Quan connector
                (210, 710, 500, 845, 14),    # Lo Ren yard
                (950, 615, 1980, 710, 12),   # East-West Avenue straight across Central Brook Bridge!
                (1425, 535, 1810, 635, 14),  # East Bank Tuu Quan patio
                (1435, 705, 1845, 920, 22),  # East Bank Dich Tram Nam Mon staging yard
            ],
            "stone_rects": [
                (575, 395, 895, 515, 14),    # West Bank Vo Quan forecourt
                (535, 565, 945, 745, 16),    # West Bank central market stone square
                (1445, 535, 1790, 615, 14),  # East Bank Tuu Quan apron
                (1465, 755, 1785, 895, 18),  # East Bank Dich Tram staging pad
            ],
        },
        "bridge": {"cx": 1275.0, "cy": 662.0, "span_m": 6.4, "depth_m": 2.9},
        "deck_px": (1150.0, 662.0),
        "gate_px": (735.0, 985.0),
        "martial": (735.0, 275.0, 0.80),
        "clinic": (275.0, 340.0, 0.54),
        "forge_shed": (205.0, 765.0, 1.00),
        "forge_hearth": (365.0, 760.0, 1.12),
        "tavern": (1620.0, 385.0, 0.78),
        "stall": (575.0, 585.0),
        "fences": (
            _fence_line_x("FWW", [145.0, 300.0, 455.0, 520.0], 985.0)
            + _fence_line_x("FWE", [950.0, 1085.0], 985.0)
            + _fence_line_x("FE", [1425.0, 1580.0, 1735.0, 1890.0], 985.0)
            + _fence_line_y("FL_W", 76.0, [430.0, 510.0, 590.0, 670.0, 750.0, 830.0, 910.0])
        ),
        "props": [
            ("ed19", "ClinicJarA", (345.0, 455.0), 0.0, 1.9),
            ("ed19", "ClinicJarB", (366.0, 461.0), 90.0, 1.7),
            ("pf_barrels_01", "ForgeBarrels", (435.0, 800.0), 0.0, 0.68),
            ("ed_a05", "ForgeCrate", (315.0, 812.0), 0.0, 1.7),
            ("pf_barrels_01", "TavernBarrels", (1450.0, 560.0), 0.0, 0.76),
            ("ed076", "TavernTableA", (1550.0, 580.0), 0.0, 0.68),
            ("ed076", "TavernTableB", (1705.0, 580.0), 0.0, 0.68),
            ("ed071", "TavernWineJar", (1505.0, 572.0), 0.0, 1.7),
            ("ed016", "LanternGateW", (645.0, 1022.0), 0.0, 0.90),
            ("ed016", "LanternGateE", (825.0, 1022.0), 0.0, 0.90),
            ("ed_a32", "RelayMilestone", (1465.0, 775.0), 0.0, 1.25),
            ("ed016", "LanternRelay", (1515.0, 782.0), 0.0, 0.90),
            ("ed_a05", "RelayCrateA", (1775.0, 845.0), 0.0, 2.1),
            ("ed_a05", "RelayCrateB", (1805.0, 862.0), 90.0, 1.8),
            ("ed_a05", "MarketCrate", (512.0, 592.0), 0.0, 1.6),
        ],
        "clinic_shelf": (225.0, 452.0, 0.0, 0.88),
        "stepstones": (
            _stone_walk_y((682, 683), 735.0, 775.0, 1185.0, 68.0, 0.54)
            + _stone_walk_y((684, 687), 735.0, 415.0, 540.0, 58.0, 0.52)
            + _stone_walk_x((682, 683), 940.0, 1110.0, 662.0, 85.0, 0.54)
            + _stone_walk_x((684, 687), 1415.0, 1850.0, 662.0, 95.0, 0.54)
        ),
        "creek_rocks": [(327, 1185.0, 320.0, 0.60), (329, 1190.0, 875.0, 0.58), (331, 1365.0, 445.0, 0.62), (327, 1365.0, 910.0, 0.60)],
        "bamboo": [(599, 75.0, 155.0, 0.66), (600, 135.0, 115.0, 0.60), (599, 1085.0, 145.0, 0.68), (600, 1385.0, 160.0, 0.66), (599, 1375.0, 1065.0, 0.64), (600, 1915.0, 260.0, 0.66)],
        "green_trees": [(185, 85.0, 250.0, 0.80), (228, 65.0, 540.0, 0.76), (190, 90.0, 1095.0, 0.80), (232, 510.0, 1115.0, 0.76), (185, 1105.0, 1110.0, 0.78), (778, 1875.0, 190.0, 0.82), (782, 1895.0, 495.0, 0.78), (779, 1875.0, 1090.0, 0.82)],
        "blossoms": [(775, 985.0, 290.0, 0.56), (247, 470.0, 210.0, 0.54), (775, 1395.0, 345.0, 0.56)],
        "detail_cx": 930,
        "chars": [
            {"pack_id": "mob_moc_nhan_za001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 680, "foot_y": 448, "rx": 14, "ry": 6},
            {"pack_id": "mob_dong_nhan_za001", "action": "idle", "dir": "south-west", "frame": 0, "cx": 790, "foot_y": 448, "rx": 14, "ry": 6},
            {"pack_id": "vo_mon_nu_dd001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 675, "foot_y": 668, "rx": 13, "ry": 6},
            {"pack_id": "vo_mon_nam_ba026", "action": "idle", "dir": "south-east", "frame": 0, "cx": 755, "foot_y": 678, "rx": 14, "ry": 6},
            {"pack_id": "mob_son_tac_bc003", "action": "idle", "dir": "south-west", "frame": 0, "cx": 865, "foot_y": 665, "rx": 14, "ry": 6},
            {"pack_id": "prop_tieu_xa", "action": "idle", "dir": "south-east", "frame": 0, "cx": 1635, "foot_y": 845, "rx": 36, "ry": 14},
        ],
    },
}
