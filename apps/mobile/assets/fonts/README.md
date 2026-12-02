# Allo

The website's display face (`--font-display` in `apps/web/src/styles.css`),
used here for display type, the "umamin" wordmark and note text. React Native
can't load woff2, so these are static TTF instances built the same way as the
website's subset in `apps/web/scripts/subset-allo.sh`:

- Source: `AlloVariableFriendly.woff2` from the `allo-font` npm package, 1.1.0.
- Optical size pinned to Display (`opsz=32`).
- One file per weight the app uses: 400 (notes), 700 (the wordmark) and 800
  (display).
- Glyphs cut to the website's latin and latin-ext ranges.

Allo is under the SIL Open Font License with no Reserved Font Name, in
`Allo-OFL.txt`, so modified builds keep the name.

To rebuild one with fonttools (`pip install 'fonttools[woff]'`), for example
700:

```py
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font = TTFont("AlloVariableFriendly.woff2")
font.flavor = None
font = instantiateVariableFont(font, {"opsz": 32, "wght": 700})
options = subset.Options()
options.layout_features = ["*"]
subsetter = subset.Subsetter(options)
# The unicodes are the LATIN and LATIN_EXT ranges in subset-allo.sh.
subsetter.populate(unicodes=subset.parse_unicodes(LATIN + "," + LATIN_EXT))
subsetter.subset(font)
font.save("Allo-Bold.ttf")
```

Then name the family "Allo" and the style in the `name` table.
