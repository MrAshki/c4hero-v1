# Architecture instructions for Codex

Use this directory as the architecture root. Write English text in ASD-STE100.
Read the repository instructions and inspect the source code, tests, configuration,
deployment files and existing architecture before you make changes.

## Files

- Use `workspace.dsl` as the entry point for the Structurizr model and views.
- Keep documents in `docs/` and decision records in `adrs/`. Use UTF-8 Markdown.
- Use `documentation-map.json` for links between elements and files.
- Keep the layout in the existing `workspace.c4hero.json` if present.
  Preserve manual positions, existing IDs, view keys, styles and unrelated edits.
  Do not generate a layout file by hand.

## Create or update the architecture

1. Check the current Git changes. Keep manual changes. Read existing files before you edit them.
2. Describe the system that the code implements. Mark proposals and unknown facts clearly.
   Do not invent services, decisions, interfaces or data flows. Exclude credentials and private data.
3. Start with a system context view and a container view for each system in scope.
   Add component views only if the code or the request supports them.
   Use stable, unique DSL IDs. Use clear names and describe each relationship and protocol.
4. For a new single-system model, put these directives in the software system block.
   Keep existing valid scopes in an existing model. Use each directory once per scope.

   ```dsl
   !docs docs
   !adrs adrs
   ```

5. Give each document a clear first heading. Describe responsibilities, interfaces,
   dependencies and constraints. Use relative links to the evidence when useful.
6. Use a unique file name such as `0001-job-id.md` for each ADR. Keep existing numbers.
   Start with `# 1. Decision title`. Include Status, Context, Decision and Consequences as level-two headings.
   Use Proposed until evidence confirms acceptance. Preserve decision history.
   Link a replacement ADR to the previous ADR.
7. Keep one file for each shared document or decision. Use the exact DSL element IDs as map keys.
   Use paths relative to this directory. Use forward slashes and the full file name.
   Only reference files in folders that the DSL declares. For example, use this format for a new map.

   ```json
   {
     "api": ["docs/api.md", "docs/job.md", "adrs/0001-job-id.md"],
     "agent": ["docs/agent.md", "docs/job.md", "adrs/0001-job-id.md"]
   }
   ```

   Replace the example data with actual IDs and paths. Preserve existing version 1 maps
   with `elements`, `docs` and `adrs` fields. Keep all valid manual links.
   If a rename is necessary, update affected map entries and cross-references together.
8. Update only the affected files. Do not install the editor in the product repository.

## Check the result

- Parse the DSL with a compatible validator when available. Check view keys and relationship endpoints.
- Parse the JSON. Check each ID, path, file name, case and ADR number. Remove duplicate links.
  Report missing or ambiguous references. Do not silently discard manual links.
- Check the diff. Report changed files, tests, open questions and any checks that you could not run.
- To inspect the result, open this directory as a collection in Architecture Desk.
  Select a container and open Docs. Check the same shared file from each linked container.
