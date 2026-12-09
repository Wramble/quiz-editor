# Media URL and Local Upload Design

## Intent

Allow a media slot in the visual editor to use either an existing project media file, an external URL, or a newly uploaded local file from the same modal.

## Goals

- Add a URL field with an explicit “Подставить ссылку” action.
- Keep local file upload as a separate explicit action labeled “Загрузить и использовать”.
- Reuse the current slot replacement and document synchronization path for both choices.
- Keep the existing media list and drag-and-drop behavior unchanged.

## Non-goals

- Download external URLs into the project.
- Validate remote availability or transcode uploaded files.
- Change exported quiz semantics beyond the selected media element’s `src`.

## Approach

Extend the existing native media modal with two sibling actions. URL input replaces the slot directly with the supplied URL; local upload continues through `PUT /api/media` and replaces the slot with the returned project-relative path. Both paths use `replacePreviewMedia` so persistence and preview refresh remain consistent.

## Decisions

- Trim URL whitespace and require a non-empty value.
- Preserve the URL exactly after trimming; do not restrict it to a particular protocol because existing quiz markup may use relative or data URLs.
- Keep upload filename/path validation on the existing server route.
