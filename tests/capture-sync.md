# Capture synchronization regression

Serve the repository on http://127.0.0.1:8879, then run with Node and Playwright:

```sh
node tests/capture-sync.cjs
MOBILE=1 node tests/capture-sync.cjs
```

Chrome uses a simulated camera. Each mood renders its existing element class and PNG assets into the existing FX canvas before capture. The test compares the displayed composite PNG with the stored photo in the same JavaScript task, checks that clearing the live layer leaves all previous photos unchanged, and composes all four stored images. Filter toggles are exercised between photos.

2026-11-03: Desktop 1280×900 at DPR 1.25 and mobile 375×812 at DPR 2 passed all four moods. The regression also verifies that completing four shots stays on CAPTURE, the heading and develop button do not overlap, deleting a shot hides the button, and only clicking it enters DEVELOP. These are automated composition tests, not a validation of real human gesture detection or physical camera latency. Real-device Safari filter fallback and manual download dialogs are not covered.

The capture surface preserves the complete rectangular view. Existing square photo-strip slots and the exported strip both use the original centered square crop, filling the frame without padding. The test checks exported crop pixels and the display cover style. Page geometry, navigation, animation, gesture recognition, and original pixel assets are unchanged.
