"""The seven people: body, clothes, hair, skin and the tint class of every garment piece.
kind of piece -> TINT id used by js/npc/humans.js (0 keep, 1 skin, 2 hair, 3 top, 4 bottom, 5 shoes, 6 inner)."""
KEEP, SKIN, HAIR, TOP, BOTTOM, SHOES, INNER = range(7)

# clothes: (folder, [tint class of each connected part, largest first; the last one repeats], stripe contrast 0..1)
PEOPLE = {
    'M_Suit': dict(g='m', age=.12, muscle=.42, weight=.46, skin='young_asian_male', brow='eyebrow004', hair='short04',
                   clothes=[('male_elegantsuit01', [TOP, BOTTOM], 1.0)], shoes='shoes03',
                   face={'head/head-oval': .3, 'nose/nose-scale-horiz-incr': .1}),
    'M_Casual': dict(g='m', age=.42, muscle=.42, weight=.60, skin='middleage_asian_male', brow='eyebrow012', hair='short02',
                     clothes=[('male_casualsuit03', [TOP, BOTTOM], .45)], shoes='shoes05',
                     face={'head/head-round': .4, 'nose/nose-width2-incr': .3, 'chin/chin-width-incr': .25, 'cheek/*-cheek-volume-incr': .25}),
    'M_Jacket': dict(g='m', age=.05, muscle=.40, weight=.40, skin='young_asian_male', brow='eyebrow008', hair='short01',
                     clothes=[('male_casualsuit05', [TOP, BOTTOM, INNER, TOP], .5)], shoes='shoes04',
                     face={'head/head-rectangular': .3, 'nose/nose-hump-incr': .2, 'mouth/mouth-scale-horiz-incr': .2, 'head/head-fat-decr': .3}),
    'F_Skirt': dict(g='f', age=.0, muscle=.36, weight=.42, skin='young_asian_female', brow='eyebrow001', hair='bob02', tights=True,
                    clothes=[('female_elegantsuit01', [TOP, BOTTOM], .3)], shoes='shoes03',
                    face={'head/head-oval': .3}),
    'F_Casual': dict(g='f', age=.05, muscle=.38, weight=.38, skin='young_asian_female', brow='eyebrow005', hair='long01',
                     clothes=[('male_casualsuit02', [TOP, BOTTOM], 1.0)], shoes='shoes05',
                     face={'head/head-round': .3, 'nose/nose-scale-vert-decr': .2, 'mouth/mouth-scale-horiz-decr': .2}),
    'F_Jacket': dict(g='f', age=.38, muscle=.40, weight=.50, skin='middleage_asian_female', brow='eyebrow010', hair='ponytail01',
                     clothes=[('male_casualsuit05', [TOP, BOTTOM, INNER, TOP], .5)], shoes='shoes04',
                     face={'head/head-round': .4, 'cheek/*-cheek-volume-incr': .2, 'chin/chin-height-decr': .2}),
    # Aya, the friend who waits at Daikichi (js/game/demo.js dresses her: mustard jacket, navy trousers, red tote): nobody else wears this
    'F_Aya': dict(g='f', age=.0, muscle=.34, weight=.33, skin='young_asian_female', brow='eyebrow001', hair='long01', blush=.5, hd=6.5, lashes='eyelashes01', fringe=True,
                  clothes=[('male_casualsuit05', [TOP, BOTTOM, INNER, TOP], .12)], shoes='shoes05',
                  face={'head/head-oval': .5, 'nose/nose-scale-vert-decr': .3, 'mouth/mouth-angles-up': -.15, 'mouth/mouth-scale-vert-decr': .15,
                        'eyes/*-eye-scale-incr': .4, 'eyes/*-eye-corner2-up': .2, 'chin/chin-width-decr': .35, 'head/head-fat-decr': .45, 'nose/nose-scale-horiz-decr': .35, 'eyebrows/eyebrows-trans-up': .3,
                        'expression/units/asian/mouth-corner-puller': .1}),
}
# someone seen from a metre away (hd): her face gets hd x the texels of the rest, more triangles, lashes, and two shapes the game drives: a smile and closed eyes
SMILE = {'expression/units/asian/mouth-corner-puller': .3, 'expression/units/asian/eye-*-slit': .15, 'expression/units/asian/eyebrows-*-up': .25}
CLOSED = {'expression/units/asian/eye-*-closure': 1.0}
# everybody: a relaxed face instead of MakeHuman's neutral stare
FACE = {'mouth/mouth-angles-up': .45, 'eyebrows/eyebrows-angle-up': .3, 'eyes/*-eye-height2-incr': .35}
FACE_F = {'chin/chin-width-decr': .4, 'nose/nose-scale-horiz-decr': .3, 'nose/nose-volume-decr': .3, 'eyes/*-eye-scale-incr': .25, 'chin/chin-prominent-decr': .2, 'mouth/mouth-scale-horiz-decr': .15}
STATURE = 1.80   # model units, like the old rigs (the crowd scales everybody to their own height)
