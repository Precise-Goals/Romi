import os
import struct
import zlib
import math

def generate_minimalist_romi_icon(size: int, maskable: bool = False) -> bytes:
    """
    Generates a high-quality monochromatic black and white icon for Romi.
    Black background with a sleek white geometric Romi transit hub emblem ('R' + transit node).
    """
    width = size
    height = size
    pixels = []

    # Center and radii
    cx = width / 2.0
    cy = height / 2.0
    
    # Outer container radius (for maskable, full bleed; for any, soft rounded rect or circle)
    # Emblem size:
    emblem_radius = size * 0.36

    for y in range(height):
        row = [0]  # Filter byte None
        for x in range(width):
            dx = x - cx
            dy = y - cy
            dist = math.sqrt(dx * dx + dy * dy)
            
            # Base color: deep monochromatic black (#09090b or #000000)
            r, g, b = 0, 0, 0
            
            # Draw sleek white geometric Romi emblem:
            # Concentric ring representing transit node / isochrone
            ring_outer = emblem_radius
            ring_inner = emblem_radius - (size * 0.055)
            
            # Inner circle (pulse core)
            core_radius = size * 0.12
            
            # Crosshair / compass tick lines (minimalist transit grid)
            is_cross_v = (abs(dx) < size * 0.02) and (abs(dy) < emblem_radius * 1.15) and (abs(dy) > core_radius * 1.1)
            is_cross_h = (abs(dy) < size * 0.02) and (abs(dx) < emblem_radius * 1.15) and (abs(dx) > core_radius * 1.1)
            
            # Antialiasing for ring
            if ring_inner <= dist <= ring_outer:
                # Ring fill
                edge_val = min(1.0, (ring_outer - dist), (dist - ring_inner))
                val = int(255 * max(0.0, min(1.0, edge_val + 0.5)))
                r, g, b = val, val, val
            elif dist <= core_radius:
                # Core solid white
                edge_val = min(1.0, core_radius - dist + 0.5)
                val = int(255 * max(0.0, min(1.0, edge_val)))
                r, g, b = val, val, val
            elif is_cross_v or is_cross_h:
                r, g, b = 255, 255, 255
            elif (dist <= core_radius * 1.6) and (dist >= core_radius * 1.35):
                # Subtle secondary orbit ring
                r, g, b = 180, 180, 180

            row.extend([r, g, b])
        pixels.append(bytes(row))

    raw_data = b"".join(pixels)
    compressed = zlib.compress(raw_data, level=9)

    png = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    ihdr_crc = struct.pack(">I", zlib.crc32(b"IHDR" + ihdr) & 0xFFFFFFFF)
    png += struct.pack(">I", len(ihdr)) + b"IHDR" + ihdr + ihdr_crc

    idat_crc = struct.pack(">I", zlib.crc32(b"IDAT" + compressed) & 0xFFFFFFFF)
    png += struct.pack(">I", len(compressed)) + b"IDAT" + compressed + idat_crc

    iend_crc = struct.pack(">I", zlib.crc32(b"IEND") & 0xFFFFFFFF)
    png += struct.pack(">I", 0) + b"IEND" + iend_crc

    return png

def main():
    icons_dir = os.path.join(os.path.dirname(__file__), "..", "public", "icons")
    os.makedirs(icons_dir, exist_ok=True)

    print(f"Generating icons in {icons_dir}...")
    icon_192 = generate_minimalist_romi_icon(192, maskable=False)
    with open(os.path.join(icons_dir, "icon-192.png"), "wb") as f:
        f.write(icon_192)

    icon_512 = generate_minimalist_romi_icon(512, maskable=False)
    with open(os.path.join(icons_dir, "icon-512.png"), "wb") as f:
        f.write(icon_512)

    icon_maskable = generate_minimalist_romi_icon(512, maskable=True)
    with open(os.path.join(icons_dir, "icon-maskable-512.png"), "wb") as f:
        f.write(icon_maskable)

    print("Successfully generated icon-192.png, icon-512.png, and icon-maskable-512.png!")

if __name__ == "__main__":
    main()
