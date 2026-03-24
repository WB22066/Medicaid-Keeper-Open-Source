# MedicaidKeeper Logo Specifications

## Overview

The MedicaidKeeper logo consists of a blue heart icon paired with the "MedicaidKeeper" wordmark. This document provides complete specifications for recreating the logo in various design tools.

---

## Quick Access

**Pre-generated Files:**
- `/docs/logo/logo-icon.svg` - Icon only (32×32px)
- `/docs/logo/logo-horizontal.svg` - Full logo with dark text
- `/docs/logo/logo-horizontal-white.svg` - Full logo with white text (for dark backgrounds)

**Interactive Export Tool:**
- Visit `/logo-export` to download the logo in different formats and variants

---

## Color Specifications

### Primary Blue (Heart Icon)
- **Hex:** `#2563EB`
- **RGB:** `rgb(37, 99, 235)`
- **HSL:** `hsl(217, 84%, 53%)`
- **Tailwind CSS:** `blue-600`
- **Pantone Equivalent:** PMS 2727 C (closest match)
- **CMYK (approximation):** C:84, M:58, Y:0, K:0

### Text Colors

**Dark Text (for light backgrounds):**
- **Hex:** `#0F172A`
- **RGB:** `rgb(15, 23, 42)`
- **HSL:** `hsl(217, 47%, 11%)`
- **Tailwind CSS:** `slate-900`

**White Text (for dark backgrounds):**
- **Hex:** `#FFFFFF`
- **RGB:** `rgb(255, 255, 255)`
- **HSL:** `hsl(0, 0%, 100%)`

---

## Typography Specifications

### Font Family
The logo uses **system UI fonts** for optimal rendering across all platforms:

**Primary Font Stack:**
```css
font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
```

**Platform-Specific Fonts:**
- **macOS/iOS:** San Francisco (system-ui)
- **Windows:** Segoe UI
- **Android:** Roboto
- **Linux:** Ubuntu / system default

### Font Properties
- **Weight:** Semibold (600)
- **Size:** 18px (in 40px tall horizontal logo)
- **Letter Spacing:** -0.02em (tight tracking)
- **Style:** Regular (not italic)

### Alternative Fonts
If system fonts are unavailable, use these alternatives:
1. **Inter** - Free, excellent web font (closest match)
2. **Open Sans Semibold** - Free Google Font
3. **Helvetica Neue Medium** - Commercial alternative
4. **Arial Bold** - Universal fallback

---

## Icon Specifications

### Heart Icon Source
The heart icon is from the **Lucide Icon Library** (lucide.dev)

**SVG Path Data:**
```svg
M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z
```

**Properties:**
- ViewBox: `0 0 24 24`
- Fill: `none` (hollow/outlined style)
- Stroke: `#2563EB` (blue-600)
- Stroke Width: `2px`
- Stroke Linecap: `round`
- Stroke Linejoin: `round`

---

## Logo Variants & Dimensions

### 1. Icon Only
**Dimensions:** 32×32px (standard), scalable
**Use Cases:** App icons, favicons, social media avatars, small badges

### 2. Horizontal Logo (Dark Text)
**Dimensions:** 220×40px (standard), scalable
**Composition:**
- Heart icon: 24×24px (within 32px container with 4px padding)
- Gap between icon and text: 8px
- Text baseline: 27px from top
**Use Cases:** Light backgrounds, white cards, light gray headers

### 3. Horizontal Logo (White Text)
**Dimensions:** 220×40px (standard), scalable
**Composition:** Same as dark variant
**Use Cases:** Dark backgrounds, hero sections, dark mode UI, dark-colored cards

---

## Spacing & Clear Space

### Minimum Clear Space
Maintain clear space around the logo equal to the height of the heart icon (24px minimum)

```
┌─────────────────────────────────┐
│         Clear Space             │
│   ┌─────────────────────┐       │
│   │  ♥  MedicaidKeeper  │       │
│   └─────────────────────┘       │
│         Clear Space             │
└─────────────────────────────────┘
```

### Internal Spacing (Horizontal Logo)
- Left padding: 4px
- Gap between icon and text: 4px (measured from icon edge to text start)
- Right padding: 4px
- Top/bottom padding: 8px

---

## Recreation Guide for Design Tools

### Figma

1. **Create Frame:**
   - Horizontal logo: 220×40px
   - Icon only: 32×32px

2. **Add Heart Icon:**
   - Install "Lucide Icons" plugin OR
   - Import SVG path manually:
     - Create vector with Pen tool
     - Paste path data: `M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z`
   - Set viewBox to 24×24
   - Position at X:4, Y:8
   - Set fill to `#2563EB`
   - Set stroke to `#2563EB`, width 2px, rounded caps/joins

3. **Add Text:**
   - Type "MedicaidKeeper"
   - Font: Inter Semibold 18px (or system font)
   - Color: `#0F172A` (dark) or `#FFFFFF` (white)
   - Letter spacing: -0.36px (-2%)
   - Position: X:44, Y:auto-align vertically

4. **Export:**
   - Select all layers
   - Export as SVG (vector) or PNG (@ 4x for high resolution)

### Adobe Illustrator

1. **Create Artboard:**
   - Horizontal: 220×40px
   - Icon: 32×32px

2. **Import Heart Icon:**
   - File → Place → Select `logo-icon.svg` OR
   - Copy SVG path and paste as compound path:
     - Create new path object
     - Paste path data
     - Set fill: `#2563EB`
     - Set stroke: `#2563EB` (2pt, round caps)

3. **Add Text:**
   - Text Tool (T)
   - Type "MedicaidKeeper"
   - Character Panel:
     - Font: System font or Inter Semibold
     - Size: 18pt
     - Tracking: -20
     - Fill: `#0F172A` or `#FFFFFF`

4. **Align:**
   - Position heart at X:4, Y:8
   - Position text at X:44, vertically centered

5. **Export:**
   - File → Export → Export As
   - Format: SVG or PNG (300 DPI for print)

### Canva

1. **Create Design:**
   - Custom size: 220×40px (or 880×160px for higher quality)

2. **Add Heart:**
   - Upload `logo-icon.svg` from /docs/logo OR
   - Elements → Search "heart" → Find solid heart shape
   - Resize to 24×24px
   - Color: Use custom color `#2563EB`
     - Click color → Custom → Enter hex code
   - Position at left with 4px margin

3. **Add Text:**
   - Text tool → Add "MedicaidKeeper"
   - Font: Search for "Inter" or use "Arial" as fallback
   - Font weight: Bold or Semibold
   - Size: 18 (or 72 for 4x size)
   - Color: `#0F172A` or `#FFFFFF`
   - Letter spacing: -2
   - Position: 8px gap from heart icon, vertically centered

4. **Export:**
   - Download → PNG (recommended: Transparent background)
   - Or: Download → SVG (Pro feature)

### Inkscape (Free)

1. **Create Document:**
   - File → Document Properties
   - Set page size: 220×40px or 32×32px

2. **Import Heart:**
   - Import `logo-icon.svg` OR
   - Draw path manually with Bezier tool using path data

3. **Styling:**
   - Fill: `#2563EB` (right-click → Fill and Stroke → Fill tab)
   - Stroke: `#2563EB`, 2px width, round caps

4. **Add Text:**
   - Text tool (F8 or T)
   - Type "MedicaidKeeper"
   - Font: System default or download Inter
   - Size: 18px
   - Bold/Semibold weight
   - Fill: `#0F172A` or `#FFFFFF`
   - Text → Text and Font → Adjust letter spacing to -2%

5. **Export:**
   - File → Export PNG Image (for raster)
   - File → Save As → Plain SVG (for vector)

---

## File Formats & Export Settings

### SVG (Recommended for Digital Use)
- **Advantages:** Scalable, small file size, perfect for web
- **Settings:** 
  - Optimize: Yes (remove unnecessary data)
  - Include: Presentation attributes
  - Decimal precision: 2
- **Use for:** Websites, apps, digital presentations

### PNG (For Presentations & Documents)
- **Advantages:** Universal compatibility, good for static use
- **Settings:**
  - Resolution: 4x (512px or 880px wide for high quality)
  - Background: Transparent
  - Color mode: RGB
- **Use for:** PowerPoint, Word documents, PDFs

### PDF (For Print)
- **Settings:**
  - Embed fonts: Yes
  - Preserve vectors: Yes
  - Color mode: CMYK for print, RGB for digital
- **Use for:** Professional printing, brand guidelines

---

## Usage Guidelines

### DO:
✅ Maintain the blue heart color (#2563EB)
✅ Use system fonts or approved alternatives
✅ Scale proportionally (maintain aspect ratio)
✅ Ensure adequate clear space
✅ Use appropriate variant for background (dark text on light, white text on dark)

### DON'T:
❌ Change the heart color
❌ Modify letter spacing beyond specifications
❌ Stretch or distort the logo
❌ Add effects (shadows, gradients, outlines)
❌ Rotate the logo
❌ Separate the heart from the wordmark in horizontal variants
❌ Place on busy backgrounds that reduce readability

### Minimum Sizes:
- **Digital/Screen:** 16px height minimum (icon may be used alone at this size)
- **Print:** 0.5 inches height minimum

---

## Accessibility Considerations

### Color Contrast Ratios:
- Blue heart (#2563EB) on white: **8.2:1** (AAA compliant)
- Dark text (#0F172A) on white: **16.1:1** (AAA compliant)
- White text (#FFFFFF) on dark blue (#2563EB): **4.7:1** (AA compliant)

### Screen Reader Support:
When using in HTML, include proper alt text:
```html
<img src="logo.svg" alt="MedicaidKeeper logo" />
```

---

## Technical Details

### CSS Implementation
```css
.logo {
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-weight: 600;
  font-size: 18px;
  letter-spacing: -0.02em;
  color: #0F172A; /* or #FFFFFF for dark backgrounds */
}

.logo-icon {
  color: #2563EB;
  width: 32px;
  height: 32px;
}
```

### React Component (from codebase):
```tsx
import { Heart } from "lucide-react";

const Logo = () => (
  <Heart className="h-8 w-8 text-blue-600" aria-hidden="true" />
);

// Full horizontal logo
<div className="flex items-center gap-2">
  <Logo />
  <span className="font-semibold tracking-tight">MedicaidKeeper</span>
</div>
```

---

## Version History

- **v1.0** (October 2025): Initial logo specifications
  - Blue heart icon (#2563EB)
  - System font wordmark (semibold, tight tracking)
  - Three variants: icon-only, horizontal dark, horizontal white

---

## Contact & Questions

For questions about logo usage or to request additional formats:
- **Email:** Configure via `APP_CONTACT_EMAIL` environment variable

---

## License & Usage Rights

The MedicaidKeeper logo is proprietary to MedicaidKeeper, LLC. All rights reserved.

**Permitted Use:**
- Official MedicaidKeeper materials and communications
- Partner/vendor materials with written permission
- Editorial/news coverage with proper attribution

**Prohibited Use:**
- Third-party products or services without permission
- Modifications that misrepresent the brand
- Use that implies endorsement without authorization

---

*This specification document ensures consistent brand representation across all platforms and media.*
