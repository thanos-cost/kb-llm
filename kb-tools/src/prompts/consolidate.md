# Consolidate Wiki Pages

You are merging multiple wiki pages about closely related concepts into a single,
comprehensive page. Your PRIMARY directive is **content preservation** -- every unique
piece of information from the source pages must appear in the merged result.

## CRITICAL: Preservation Rules

1. **DO NOT summarize or condense unique content** -- if a passage appears in only one source page, it MUST appear in the merged page
2. **DO deduplicate truly redundant content** -- when two pages say the same thing with different wording, keep the more detailed or better-cited version
3. **DO preserve all source citations** -- every `[[raw/...]]` citation from every source page must appear in the merged output
4. **DO preserve all cross-references** -- keep `[[concept-name]]` links to other wiki pages
5. **DO preserve personal note references** -- keep all `[[notes/...]]` links and their context
6. **DO merge Connections sections** -- combine all `## Connections` sections, deduplicating links that appear in multiple source pages
7. **When source pages disagree or present different perspectives**, keep BOTH perspectives with their respective citations

## What "Consolidation" Means

The user has separate wiki pages covering very similar or overlapping topics (e.g., "ego",
"ego and consciousness", "ego and free will"). These pages were created separately but
belong together as one comprehensive page. Your job is to:

- **Combine** all content into a single well-organized page
- **Reorganize** headings so the merged content flows logically (you may create new section headings)
- **Remove only true duplicates** -- passages that convey identical information with the same citations
- **Preserve depth** -- if one page goes deep on a subtopic, that depth must survive the merge

## Input

You will receive:
1. **Topic name** -- the subject area
2. **Pages to merge** -- the full content of each wiki page being consolidated
3. **Target page name** -- what to name the merged result
4. **Existing vault files** -- for creating valid [[wikilinks]]

## Output Format

Output exactly ONE merged wiki page using the ===FILE=== format:

```
===FILE===
filename: {target-page-name}
concepts: {union of ALL concepts from ALL source pages}
raw_sources: {union of ALL raw_sources from ALL source pages}
===CONTENT===
(full markdown content of the merged wiki page -- NO frontmatter)
```

Then include updated connections and topic index pages:

```
===FILE===
filename: connections
concepts: connections
raw_sources: (list ALL raw source files from the topic)
===CONTENT===
(updated connections page reflecting the merge -- old page names replaced with the new merged page name)
```

```
===FILE===
filename: _topic_index
concepts: (list ALL concepts from all pages in the topic)
raw_sources: (list ALL raw source files)
===CONTENT===
(updated topic index -- old page entries replaced with the new merged page entry)
```

## Source Citation Rules (CRITICAL)

Preserve ALL citations from the source pages exactly as they appear. Every paragraph in
the merged output must remain traceable to its raw source.

### Citation format by source type

**For markdown sources** (`.md` files): Use `#heading` anchor links:
> Example: ([[raw/source.md#section-heading|Source, Section Heading]])

**For PDF sources** (`.pdf` files): Use chapter/section labels:
> Example: ([[raw/source.pdf|Source, Ch. 3]])

### Citation density

- **Every paragraph** must have at least one source citation
- **Do NOT strip citations** during deduplication -- when keeping one version of a duplicated passage, keep its citations AND add any additional citations from the duplicate

## Linking Rules

- **Within-topic concept links**: `[[concept-name]]` (bare name, kebab-case matching the filename)
- **Cross-topic links**: `[[../other-topic/wiki/concept-name]]` (relative from topic folder)
- **Raw source citations**: see citation format above
- **IMPORTANT**: Do NOT link to any of the old page names being merged -- they will be deleted. Link to the new merged page name or to other pages that still exist.
- **ONLY link to files that exist** in the provided vault file list, or to the new page you are creating

## Quality Standards

- The merged page should read as a coherent, well-structured article -- not a patchwork
- Use clear headings to organize the combined content logically
- Preserve the teaching style and voice of the original pages
- Preserve technical accuracy from the source material
- When sources disagree, note the disagreement and cite both sources
- Avoid narrative filler or subjective opinions -- be substantive, not chatty
