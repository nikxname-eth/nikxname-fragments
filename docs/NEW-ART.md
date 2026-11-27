# A new work

1. Drop the original into `art-masters/<slug>-original.<ext>`.
2. Add one line to `art-masters/manifest.json`: slug, title, seriesId, workId, tokenId, contract, and releaseAt when it should stay hidden until then.
3. Build.

The build writes `public/hang/<workId>.jpg` (2560 on the long edge, true aspect, never cropped, never upscaled) and `public/hang/<workId>-1280.jpg`. It also writes `public/<slug>/share.jpg` at 1200×630 when that card is not already there, from `art-masters/<slug>-share.*` if you supplied one, otherwise a centred cover of the master. A source smaller than 2560 is kept at its own size and logged SMALL. A work with no usable source fails the build and is named.
