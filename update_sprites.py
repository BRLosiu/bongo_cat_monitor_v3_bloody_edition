#!/usr/bin/env python3
"""
Quick script to update all sprite references in bongo_cat_V2.ino to use V2 system
"""

# Read the file
with open('bongo_cat_V2.ino', 'r') as f:
    content = f.read()

# Define sprite replacements
replacements = {
    '&standardbody1': 'v2_get_sprite(SPRITE_STANDARDBODY1)',
    '&bodyeartwitch': 'v2_get_sprite(SPRITE_BODYEARTWITCH)',
    '&stock_face': 'v2_get_sprite(SPRITE_STOCK_FACE)',
    '&happy_face': 'v2_get_sprite(SPRITE_HAPPY_FACE)',
    '&blink_face': 'v2_get_sprite(SPRITE_BLINK_FACE)',
    '&sleepy_face': 'v2_get_sprite(SPRITE_SLEEPY_FACE)',
    '&leftpawdown': 'v2_get_sprite(SPRITE_LEFTPAWDOWN)',
    '&rightpawdown': 'v2_get_sprite(SPRITE_RIGHTPAWDOWN)',
    '&twopawsup': 'v2_get_sprite(SPRITE_TWOPAWSUP)',
    '&left_click_effect': 'v2_get_sprite(SPRITE_LEFT_CLICK_EFFECT)',
    '&right_click_effect': 'v2_get_sprite(SPRITE_RIGHT_CLICK_EFFECT)',
    '&sleepy1': 'v2_get_sprite(SPRITE_SLEEPY1)',
    '&sleepy2': 'v2_get_sprite(SPRITE_SLEEPY2)',
    '&sleepy3': 'v2_get_sprite(SPRITE_SLEEPY3)',
    '&table1': 'v2_get_sprite(SPRITE_TABLE1)'
}

# Apply replacements
for old, new in replacements.items():
    content = content.replace(old, new)
    print(f"Replaced: {old} -> {new}")

# Write back to file
with open('bongo_cat_V2.ino', 'w') as f:
    f.write(content)

print("✅ All sprite references updated to V2 system!")
