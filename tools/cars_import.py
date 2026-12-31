# How to read each downloaded car. build-car.py turns them into game models.
# length: metres. front: which way the nose points in the source (1 is +y, -1 is -y, '+x', '-x'). tyre: material or part name of the tyres; what lies inside
# a tyre becomes that wheel. rims: wheel materials that are rim. spare: skip tyres this far from the rear end (part of the length). without: parts to leave out. more: materials that need more faces than others. flip: parts the artist left inside out. erase: lettering to remove, as image name and left, top, right, bottom (0 to 1). split: tyre and rim share
# one picture, beyond this part of the radius it is plain rubber. mirror: (closed door, open door). lensBelow: glass lower than this part of the height covers
# lamps. rearRed: and at the back it is a lamp of this colour. color: own colours, they also remove lettering that was painted on.
# kinds: first match wins. drop, paint, gloss, glass, lens, tail, lamp, chrome, rim, rubber, caliper, badge, part
TAIL, TYRE = (0.42, 0.01, 0.01), (0.012, 0.012, 0.012)
look = lambda **c: {'tail': TAIL, 'rubber': TYRE, **c}
MORE = {
    'nano': dict(length=3.10, front='-x', tyre=r'^pneu$', rims=r'Matal|chrome', color=look(paint=(0.72, 0.42, 0.02)),
        kinds=[(r'wood|lether|kuze|sedacky|perfored|carpet|klimat|radio|display|speaker|mat_red', 'drop'), (r'^carpaint', 'paint'), (r'^chrome_red|^red_glass', 'tail'), (r'^chrome_orage', 'lamp'), (r'^Transparent', 'glass'), (r'^Architectural', 'lens'), (r'^chrome$', 'chrome'), (r'^pneu', 'rubber')]),
    'thar': dict(length=3.99, front=-1, tyre=r'Surface38SG', spare=0.12, faces=90000, rims=r'Surface39SG', color=look(lamp=(0.8, 0.78, 0.7)),
        kinds=[(r'Surface(45|46)SG', 'drop'), (r'Surface(43|21|2|44|33|4|3|1)SG', 'paint'), (r'Surface41SG', 'glass'), (r'Surface(42|37)SG', 'tail'), (r'Surface(8|9|11|12|13|14)SG', 'lamp'), (r'Surface39SG', 'rim'), (r'Surface38SG', 'rubber')]),
    'datsun': dict(length=4.40, front=-1, tyre=r'^SSR_Tire', rims=r'^SSR_Rim', color=look(paint=(0.60, 0.17, 0.01)),
        kinds=[(r'CarPaint', 'paint'), (r'Chrome', 'chrome'), (r'Carbon', 'gloss'), (r'_lamp|Lens', 'lamp'), (r'Windows', 'glass'), (r'Tire', 'rubber')]),
    'kenmeri': dict(length=4.46, front=1, tyre=r'^Tire$', rims=r'_Color$', color=look(paint=(0.55, 0.56, 0.56)),
        kinds=[(r'^Shadow|^Stickers|^Inside', 'drop'), (r'^Paint', 'paint'), (r'^Chrome|^Mirror|^Exhaust', 'chrome'), (r'^Light|^LampCover', 'lamp'), (r'^Windows', 'glass'), (r'Logo|GasCap', 'badge'), (r'_Color$', 'rim'), (r'^Tire', 'rubber')]),
    'rx7': dict(length=4.28, front=-1, tyre=r'^wheel$', split=0.68, lensBelow=0.68, faces=80000, rearRed=(0.16, 0.006, 0.006), color=look(paint=(0.012, 0.07, 0.28)),
        kinds=[(r'^Car_body', 'paint'), (r'^Glass', 'glass'), (r'^Chrome', 'chrome'), (r'^Headlight', 'lamp')]),
    'civic': dict(length=4.18, front=-1, tyre=r'^Tire', rims=r'^Silver', lensBelow=0.66, color=look(paint=(0.62, 0.61, 0.57), chrome=(0.6, 0.6, 0.6)),
        kinds=[(r'^Body', 'paint'), (r'^Glass_MAT', 'glass'), (r'^Glass_02', 'tail'), (r'^Silver|^Mirror', 'chrome'), (r'^Tire', 'rubber')]),
    'ae86': dict(length=4.20, front=-1, tyre=r'^TireMaterial', rims=r'^Rim', caliper=r'BrakeCaliper', color=look(paint=(0.62, 0.62, 0.60)),
        kinds=[(r'^Interior|^Steering|^Seatbelt|^License|^Shadow', 'drop'), (r'^Primary', 'paint'), (r'^Secondary|^Trim1', 'gloss'), (r'^LampCovers', 'lamp'), (r'^Reflector|^Mirror', 'chrome'), (r'^Windows', 'glass'), (r'^Trueno', 'badge'), (r'^Rim', 'rim'), (r'^BrakeCal', 'caliper'), (r'^Tire', 'rubber')]),
    'e30': dict(length=4.35, front=-1, tyre=r'_TIRE$', rims=r'_RIM$', caliper=r'Brembo', color=look(paint=(0.44, 0.012, 0.012)),
        kinds=[(r'^Logo_Plane', 'drop'), (r'_PAINT', 'paint'), (r'_CHROME|_MIRROR|HEADLIGHT', 'chrome'), (r'_LENS|TAILLIGHT', 'lamp'), (r'_EMBLEMS', 'badge'), (r'_WINDOWS', 'glass'), (r'_RIM', 'rim'), (r'Brembo', 'caliper'), (r'_TIRE', 'rubber')]),
    'delta': dict(length=3.90, front=-1, tyre=r'^Tire$', rims=r'^material$|^rim_2$', color=look(paint=(0.012, 0.035, 0.15)),
        kinds=[(r'^Number|^Shield|^Red_Suns|^Legion|^Legend', 'drop'), (r'^Paint', 'paint'), (r'^Chrome', 'chrome'), (r'^Light_Rear|^LightBump_rear', 'lamp'), (r'^Light', 'lamp'), (r'^Logo', 'badge'), (r'^glass', 'glass'), (r'^material$|^rim_2', 'rim'), (r'^Tire', 'rubber')]),
    'p930': dict(length=4.29, front=-1, tyre=r'^930_tire', rims=r'^930_rim', faces=80000, color=look(paint=(0.010, 0.010, 0.012), lamp=(0.75, 0.74, 0.7)),
        kinds=[(r'^plate|stickers|wunderbaum|^material_0|^coat', 'drop'), (r'^paint$', 'paint'), (r'chromes', 'chrome'), (r'refraction', 'lens'), (r'lights', 'lamp'), (r'^glass', 'glass'), (r'_rim', 'rim'), (r'_tire', 'rubber')]),
    'c7': dict(length=4.49, front=-1, tyre=r'^TireMaterial', rims=r'^material$|^Lug', caliper=r'Brake_Caliper', faces=76000, more={r'^Mesh': 8}, color=look(paint=(0.02, 0.17, 0.32)),
        kinds=[(r'^Shadow|^License|^Interior|^Undercarriage', 'drop'), (r'^Car_Paint$', 'paint'), (r'^Car_Paint_2|^Glossy|^WindowBorder', 'gloss'), (r'^Chrome|^Reflectors|^Exhaust$|Mirrors', 'chrome'), (r'Red_Cover|^Spoiler_Light', 'tail'), (r'^Headlight_Cover', 'lens'), (r'_Cover|Lens$', 'lamp'), (r'^Windows', 'glass'), (r'Emblem', 'badge'), (r'Caliper', 'caliper'), (r'^material$|^Lug', 'rim'), (r'^Tire', 'rubber')]),
    'mach1': dict(length=4.81, front='+x', tyre=r'(^| )Tire(\.\d+)?_high', rims=r'Chrome|Matte_Metal|Black_Shiny', mirror=(r'Door_R_high', r'Door__L_high'), without=r'Light_Inside_high', faces=80000, big=1024, color=look(lamp=(0.8, 0.8, 0.75)),
        kinds=[(r'^Leather|^Floor', 'drop'), (r'^Metal_Finish', 'paint'), (r'^Chrome', 'chrome'), (r'^Black_Shiny', 'gloss'), (r'^Tires_Wood', 'rubber'), (r'^Glass_Font|^White', 'lamp'), (r'^Glass|^Dark_glass', 'glass'), (r'^Red_', 'tail'), (r'^Reflective', 'gloss')]),
    'challenger': dict(length=4.87, front=-1, tyre=r'^tire$', rims=r'^material_7$', faces=85000, color=look(paint=(0.62, 0.13, 0.006)),
        kinds=[(r'^License|^material$', 'drop'), (r'^Body', 'paint'), (r'^Chrome|^Mirror', 'chrome'), (r'^RearLights|^RedPlastic', 'tail'), (r'^Lens', 'lens'), (r'^FrontLight|^WhitePlastic', 'lamp'), (r'^Orange', 'gloss'), (r'^Glass', 'glass'), (r'^material_7', 'rim'), (r'^tire', 'rubber')]),
    'gallardo': dict(length=4.35, front=-1, tyre=r'^tire$', rims=r'^material$', caliper=r'caliper', color=look(paint=(0.22, 0.42, 0.012)),
        kinds=[(r'^interior|^dashbard', 'drop'), (r'^paint$', 'paint'), (r'^paint_sec', 'gloss'), (r'^Chrome', 'chrome'), (r'^glass_red|^light_glow_back', 'tail'), (r'^glass_trans', 'lens'), (r'^glass_(yellow|lens)|^light_inner|^chrome_light|^emission', 'lamp'), (r'^glass', 'glass'), (r'^mirror', 'chrome'), (r'bull', 'badge'), (r'^material$', 'rim'), (r'^caliper', 'caliper'), (r'^tire', 'rubber')]),
    'countach': dict(length=4.14, front='-x', tyre=r'^Meshpart2Mtl', rims=r'^Meshpart3Mtl', color=look(paint=(0.60, 0.60, 0.58)),
        kinds=[(r'^Meshpart19M', 'paint'), (r'^Meshpart24M', 'glass'), (r'^Meshpart(17|26)M', 'lamp'), (r'^Meshpart3M', 'rim'), (r'^Meshpart2M', 'rubber'), (r'^Meshpart(32|62|67)M', 'badge'), (r'^Meshpart53M', 'chrome')]),
    'revuelto': dict(length=4.95, front=-1, tyre=r'^Tire$', rims=r'^material$', caliper=r'Caliper', color=look(paint=(0.70, 0.13, 0.008)),
        kinds=[(r'^Interior|^Steering|^Start|^Cluster|^Sphere', 'drop'), (r'^Body', 'paint'), (r'^Carbon', 'gloss'), (r'^Exhaust|^mirror', 'chrome'), (r'^Windows', 'glass'), (r'^Headlight_glass', 'lens'), (r'^Tail', 'tail'), (r'^Headlight|^Turning|^Light', 'lamp'), (r'^Logo', 'badge'), (r'^material$', 'rim'), (r'^Caliper', 'caliper'), (r'^Tire', 'rubber')]),
    'db11': dict(length=4.74, front=1, tyre=r'^Tire_(Treads|Sidewall)', rims=r'^Painted_Black|^Black_Metal|^Rim_White|^Aluminium', lensBelow=0.66, faces=95000, flip=r'^Right Door_', color=look(paint=(0.02, 0.07, 0.19)),
        kinds=[(r'^Dashboard|^Leather|^Stitch|^Headliner|^Interior|^Carpet|^Gauges|^Alcantara|^Speedo|^Screen|^Hose|^Engine|^Stickers|^Misc|^License|^material$|^Gray|Signature', 'drop'), (r'^Body_Color', 'paint'), (r'^Painted_Black|^Splitter', 'gloss'), (r'^Chrome|^Mirror|^Aluminium', 'chrome'), (r'^Lights_Glass', 'lens'), (r'^Glass', 'glass'), (r'^Brake_Lights|^Taillights|^Rear_Lights', 'tail'), (r'_Lights|_Beams|Blinker', 'lamp'), (r'^Badge', 'badge'), (r'^Tire', 'rubber')]),
    'ranger': dict(length=5.35, front=-1, tyre=r'^tyre', rims=r'^black_rim|^material$|^chrome', faces=92000, more={r'^carpaint': 5, r'^tyre': 8, r'^windows': 8, r'^chrome|^clear|^red': .5}, color=look(paint=(0.05, 0.075, 0.09)),
        kinds=[(r'^interior', 'drop'), (r'^carpaint', 'paint'), (r'^Material__(27|31)|^black_gloss', 'gloss'), (r'^chrome|^mirror', 'chrome'), (r'^clearglass', 'lens'), (r'^redglass', 'tail'), (r'^windows', 'glass'), (r'^Material__(29|32|34)', 'badge'), (r'^black_rim', 'rim'), (r'^tyre', 'rubber')]),
    'bokaroo': dict(length=4.25, front='+x', tyre=r'^RO1a_Tire', big=1024,
        kinds=[(r'Interiors|^Numberplates', 'drop'), (r'Bodymat', 'paint'), (r'Transperent', 'glass'), (r'^UCB_Lights', 'lamp'), (r'^UCB_BOTTOM', 'gloss'), (r'^Carbadges', 'badge')]),
    'lasley': dict(length=3.12, front='+x', tyre=r'^RB1c_Tire', big=1024, lensBelow=0.6, color={'paint': (0.02, 0.09, 0.055)},
        kinds=[(r'Interiors|^Numberplates|^Carbadges', 'drop'), (r'Bodymat', 'paint'), (r'Transperent', 'glass'), (r'^UCB_Lights', 'lamp'), (r'^UCB_BOTTOM', 'gloss')]),
    'kansai': dict(length=4.50, front=-1, tyre=r'(back|front)_wheel_wheels', big=1024, lensBelow=0.5, erase=[('Image_15', 0.785, 0.365, 0.812, 0.49)], rearRed=TAIL,
        kinds=[(r'^interior', 'drop'), (r'^body|^roof', 'paint'), (r'^glass', 'glass'), (r'^exterior', 'gloss')]),
    'howl': dict(length=4.94, front='+x', tyre=r'^wheels_mat', big=1024, lensBelow=0.6, rearRed=TAIL,
        kinds=[(r'^interior', 'drop'), (r'^body', 'paint'), (r'^glass', 'glass'), (r'^details', 'gloss')]),
}
