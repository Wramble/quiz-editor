# Preview Media and Controls Design

## Intent

Make visual slide editing usable when a template contains empty media slots, keep the media browser focused on real media files, and make the embedded preview deterministic instead of following quiz timers. Add common preview aspect ratios without changing the exported quiz document.

## Goals

- Select or upload media directly into an image, video, or audio slot in the preview.
- Continue supporting drag-and-drop replacement.
- Return only supported image, video, and audio files from the media API and editor list.
- Stop automatic slide changes in preview regardless of slide `data-autoslide` attributes.
- Allow preview navigation to be configured as stopped or looped, with stopped as the default.
- Allow switching between 16:9, 4:3, 3:4, 9:16, and 1:1 preview frames.

## Non-goals

- Change exported quiz timing or slide markup semantics.
- Add media deletion, transcoding, or a media library database.
- Add third-party upload or UI dependencies.

## Constraints

- Keep the existing local Node HTTP server and browser editor architecture.
- Keep uploads inside the project `media/` directory.
- Preserve the current template and media drag-and-drop flows.
- Use a preview-only configuration; aspect ratio and preview mode are not written into `index.html`.

## Approaches

1. Put media selection and upload in a modal opened from each preview media slot. This keeps the preview compact while allowing click, drag-and-drop, and upload to share one replacement path.
2. Add permanent controls beside every media element. This exposes more controls but makes the slide preview noisy and duplicates media-list behavior.
3. Use a separate media-management page. This would require leaving the current slide context and would not solve direct slot assignment.

The implementation uses approach 1 because it keeps the existing visual editor layout and centralizes replacement in `replacePreviewMedia`.

## Implementation decisions

- `PUT /api/media?path=...` accepts the selected file as a raw request body and writes it below `media/` after path validation.
- `listMedia` filters by image, video, and audio extensions before returning paths.
- Empty template media elements are styled as drop/click slots inside the preview iframe.
- Preview initializes Reveal with `autoSlide: 0`; the UI mode changes only Reveal's manual navigation loop flag.
- The ratio selector changes CSS on the preview host and does not modify the quiz HTML.
