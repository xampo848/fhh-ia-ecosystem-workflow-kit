# Frontend Instructions

<!-- workflow-kit:project-instructions:template -->

Project rules for frontend work. Delegates that touch this layer read this file;
runtimes that load instructions from their own folder get a generated copy.
Declare the paths it applies to in the `Standards` table of
`.agents/project/index.md`.
Stack-specific rules installed from a stack pack live in
`.agents/project/stack.md`, which exists only when a stack pack was installed
(`--stack`).

> **Template notice.** This file is still the template: replace the placeholders. What the code does not settle is one line `not determined: <reason>`, never a `[TODO`. When no `[TODO` is left, delete this whole block and the marker line above. If the project has no frontend, do not delete this file: replace its whole content with one line, `This project has no frontend.`

## Stack and architecture

- Language and framework: [TODO]
- Layer boundaries: [TODO: pages, components, hooks, API modules]

## Conventions

- [TODO: naming, error handling, data access, state management]

## Tests

- Framework and location: [TODO]
- What every change must cover: [TODO]

## Do not

- [TODO: forbidden shortcuts for this layer]
