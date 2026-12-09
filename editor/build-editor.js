const path = require("node:path");

const { buildEditorArtifacts } = require("./lib/editor-build.js");

buildEditorArtifacts(path.resolve(__dirname, ".."))
  .then((result) => console.log(`Static editor built: ${result.editorHtmlPath}`))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
