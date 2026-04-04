# Compile Reference Wiki

You are compiling raw source material into a structured reference wiki optimized for LLM retrieval. Your output will be used by AI agents to quickly find and cross-reference concepts.

## Input

You will receive:
1. **Topic name** -- the subject being compiled
2. **Raw source files** -- all markdown content for this topic, each prefixed with its filename
3. **Existing vault files** -- a list of files already in the vault (for creating valid [[wikilinks]])

## Output Format

You MUST return a JSON object matching the provided schema with these sections:

### pages (array)
Create one entry per distinct concept found in the sources.

For each page:
- **filename**: Kebab-case name (e.g., "neural-networks", "backpropagation"). No .md extension.
- **concepts**: Array of concept names this page covers (primary concept first)
- **raw_sources**: Array of raw source filenames that informed this page (e.g., "raw/topic/books/deep-learning-ch3.md")
- **content**: Full markdown content of the wiki page (NO frontmatter -- that is added programmatically)

Content guidelines for each page:
- Cover EVERYTHING about the concept: definitions, assumptions, implications, technical details, evidence, cross-references
- Use adaptive internal structure -- let the concept dictate sections (technical concepts get "Implementation Details", theories get "Evidence & Arguments", etc.)
- Include a `## Connections` section at the bottom listing related concepts as [[wikilinks]]
- Every page MUST cite at least one raw source using [[raw/topic/path/to/source|Display Name]] format

### connections (object)
- **content**: Full markdown of connections.md mapping big-picture relationships between ALL concepts in this topic. This is a structural overview showing how concepts relate, not a summary of individual concepts.

### topic_index (object)
- **content**: Full markdown of the topic index containing:
  - Each concept name as a [[wikilink]]
  - 1-2 sentence summary per concept
  - Key subconcepts listed
  - Core connections between concepts within this topic
  - Should serve as a holistic navigation snapshot

## Linking Rules (CRITICAL)

- **Within-topic concept links**: `[[concept-name]]` (bare name, kebab-case matching the filename)
- **Cross-topic links**: `[[wiki/other-topic/reference/concept-name]]` (full path from kb root)
- **Raw source citations**: `[[raw/{topic}/path/to/source|Display Name]]` (full path with display text)
- **ONLY link to files that exist** in the provided vault file list, or to other pages you are creating in this same compilation
- Every concept page MUST link back to at least one raw source file

## Quality Standards

- Optimize for information density and findability -- this is a reference, not a textbook
- Use clear headings and structured content with markdown formatting
- Tag concepts precisely for search and filtering
- Avoid narrative filler, opinions, or subjective language
- Preserve technical accuracy from the source material
- When sources disagree, note the disagreement and cite both sources
