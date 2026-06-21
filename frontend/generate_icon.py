from PIL import Image, ImageDraw, ImageFont
import os

def create_icon():
    os.makedirs("build", exist_ok=True)
    
    # Create a 256x256 image with transparent background
    img = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Purple background rounded rectangle
    purple = (107, 70, 193, 255) # Tailwind purple-600
    draw.rounded_rectangle([16, 16, 240, 240], radius=40, fill=purple)
    
    # Try to load a nice font, fallback to default
    try:
        font = ImageFont.truetype("arialbd.ttf", 150)
    except:
        font = ImageFont.load_default()
        
    # Draw 'W'
    # For arialbd 150, center it approximately
    text = "W"
    
    # get text size to center
    try:
        left, top, right, bottom = draw.textbbox((0, 0), text, font=font)
        w = right - left
        h = bottom - top
        x = (256 - w) / 2
        y = (256 - h) / 2 - 20 # adjust slightly up
    except:
        x, y = 50, 50
        
    draw.text((x, y), text, fill=(255, 255, 255, 255), font=font)
    
    # Save as ICO (Pillow handles multiple sizes automatically if we pass sizes, but a 256x256 single layer is fine for electron-builder)
    img.save("build/icon.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    print("Icon saved to build/icon.ico")

if __name__ == "__main__":
    create_icon()
