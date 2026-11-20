# Archivo Expanded

The website sets Archivo at `font-stretch: 112%` (`.font-display` in
`apps/web/src/styles.css`). React Native can't set a variable font's width
axis, so these are static instances of Google Fonts' `Archivo[wdth,wght].ttf`
at `wdth=112`, for the weights the app uses: 400 (notes), 700 (the wordmark)
and 800 (display). Archivo is under the SIL Open Font License, in
`Archivo-OFL.txt`.

To rebuild one with fonttools, for example 700:

```py
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font = instantiateVariableFont(TTFont("Archivo[wdth,wght].ttf"), {"wght": 700, "wdth": 112})
font.save("ArchivoExpanded-Bold.ttf")
```

Then rename the family to "Archivo Expanded" in the `name` table, so it can't
be mistaken for the stock font.
