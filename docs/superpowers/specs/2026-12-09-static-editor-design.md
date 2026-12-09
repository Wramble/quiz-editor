# Static editor for GitHub Pages

## Intent

Make the quiz editor openable as ordinary static files on GitHub Pages while
keeping the existing quiz presentation unchanged. The static entry point is
`editor.html` next to `index.html`; the rest of the editor runtime remains
under `editor/`.

The editor is a browser-side tool. It does not publish to GitHub, call the
GitHub API, or persist changes back to the repository. The existing export
workflow becomes a ZIP download containing the edited `index.html` and only
the media files referenced by that final HTML.

## Goals

- Open `editor.html` from a GitHub Pages project subpath, not only from `/`.
- Load the current `index.html` and editor metadata using same-origin static
  requests.
- Preserve the current visual editor, round settings, slide settings, theme
  settings, preview, and source editing behavior.
- Allow uploading new media in the browser and place it under the current
  round's `media/<folder>/` path, matching the local editor behavior.
- Export a ZIP with this exact logical layout:

  ```text
  index.html
  media/
    ...only files referenced by index.html...
  ```

- Preserve subdirectories and Unicode filenames in exported media paths.
- Keep the local Node server available for development where useful, but make
  it optional for the static editor.

## Non-goals and anti-goals

- The static editor will not commit, push, or publish changes.
- It will not write files to the GitHub repository or require a GitHub token.
- It will not include Reveal.js runtime files, plugins, or editor assets in the
  export ZIP; those already belong to the existing project deployment.
- It will not promise persistence after a page reload. The durable artifact is
  the downloaded ZIP.
- It will not rely on a server directory listing at runtime.

## Constraints from the current project

The current editor server provides four file-system operations: read the
document, enumerate media, enumerate themes, and write the document/media;
it also provides a development live-reload stream and serves editor/assets.
The actual editing and HTML transformations already happen in the browser.
The static port should replace only the file-system bridge and live reload.

## Chosen approach

Use a build-time manifest plus a static browser adapter.

`npm run build:editor` will generate project-relative manifests from the
repository:

- `editor/media-manifest.json` lists available media files;
- `editor/theme-manifest.json` lists available Reveal theme CSS files.

The static entry point will use relative URLs so the same files work at a
GitHub Pages project URL such as `/quiz-editor/`. Its runtime layout is:

```text
editor.html
editor/
  editor.js
  editor.css
  quiz-settings.mjs
  media-manifest.json
  theme-manifest.json
  ...ZIP runtime dependency...
```

The existing source layout may remain internal to the build, but the generated
static artifact must expose the layout above. Local development may continue
to serve the same artifact through the Node server.

At runtime, existing media are fetched from their relative project paths when
the user exports. Newly selected files are kept as browser `File` objects and
assigned the current round's `media/<folder>/filename` path. Export parses the
final HTML for media references, resolves each reference either from the
repository or from an uploaded in-memory file, and fails with a visible error
if a referenced file cannot be included.

The ZIP writer may be selected by the implementer, but it must work in the
static browser bundle without a CDN or network request at runtime.

## Decisions confirmed during review

- `npm run build:editor` writes `editor.html` and generated manifest files
  directly into the repository. They are checked in and are the files served
  by GitHub Pages; there is no separate deploy directory.
- The local `npm run editor` mode keeps filesystem-backed Save, backups,
  uploads, and live reload. Static mode is read-only with respect to the
  repository and uses ZIP export as its durable output.
- Export inspects media-bearing HTML attributes such as `src`, `poster`,
  `<source>`, and Reveal background attributes, but only local references under
  `media/` are packaged. External/data URLs and project assets outside
  `media/` remain unchanged and are not copied into the ZIP. A missing local
  `media/...` file is an export error.
- New uploads appear in the browser media list immediately. If the target
  `media/<folder>/<filename>` already exists, the editor asks before replacing
  it; the chosen bytes are then used consistently by preview and export.

## Alternative approaches considered

1. **Build-time manifests plus ZIP export — chosen.** Keeps the existing media
   picker and theme selector, has deterministic GitHub Pages behavior, and
   limits the static changes to the file-system boundary.
2. **No manifest.** The editor could infer only media already referenced by
   `index.html` and newly uploaded files. This avoids a build step but removes
   the current ability to browse unused project media, so it does not preserve
   the editor behavior.
3. **File System Access API.** The editor could ask the user to open the local
   project directory and write files directly. This is browser-dependent,
   does not solve GitHub Pages usage, and conflicts with the requested ZIP
   workflow.

## Acceptance criteria

- Opening `editor.html` from a project-path static host loads without Node or
  API endpoints.
- The editor can load the current quiz, list existing media/themes, edit the
  document, and preview changes.
- Uploading a file while a round folder is selected assigns the expected
  `media/<folder>/filename` path.
- Export downloads a ZIP containing `index.html` and only referenced media,
  including newly uploaded files, with no missing referenced assets.
- The exported `index.html` keeps its existing relative asset paths.
- Local editor tests and a static-host smoke test pass.
