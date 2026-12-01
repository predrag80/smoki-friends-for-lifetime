# Assets

`smoki-pakovanje.webp` — packshot of the Smoki package (front, sharp, plain or transparent background).
It is sent to the image model as a reference so the real package appears in every scene
(`PRODUCT_REFERENCE_IMAGE`, default `assets/smoki-pakovanje.webp`). Without the file, photos are made without
the package.

Packaging per period (visual direction): Danas uses this packshot as it is; Jednog dana asks the model for an evolved
design of the same package (same red colour, logo and brand elements). For Juče, put a packshot of the old package
here (for example `smoki-pakovanje-staro.webp`) and set `PRODUCT_REFERENCE_IMAGE_PAST`; until then Juče uses today's
package.
