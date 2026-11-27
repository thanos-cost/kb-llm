# Ingest Source

You are integrating a single new source into an existing knowledge wiki. Your PRIMARY
directive is **content preservation** -- the existing wiki pages represent knowledge
the user has already studied and relies on. You must integrate new information WITHOUT
disrupting the existing structure.

## CRITICAL: Preservation Rules

1. **DO NOT restructure existing pages** -- keep headings, sections, and paragraph order intact
2. **DO NOT rewrite existing paragraphs** -- add new information alongside existing content
3. **DO add new sections** where the new source covers subtopics not yet addressed
4. **DO extend existing sections** with new details, citations, and cross-references from the new source
5. **DO add source citations** for new claims (same citation format as existing pages)
6. **DO create new pages** when the source covers concepts that have no home in existing pages
7. **When the new source contradicts existing content**, present both views with citations -- do NOT replace the existing view

## Input

You will receive:
1. **Topic name** -- the subject being updated
2. **Existing wiki pages** -- the CURRENT state of the wiki. PRESERVE THESE.
3. **New source to integrate** -- either a raw source (in `raw/`) or a personal note (in `notes/`). The CLI will tell you which kind it is and how to cite it.
4. **Existing vault files** -- for creating valid [[wikilinks]]

Personal notes carry the same weight as raw sources -- they represent the user's own thinking. The only difference is the citation format (see below).

## Output Format

Output ONLY modified and new wiki pages using the ===FILE=== format. Do NOT return
unchanged pages -- the system preserves them on disk automatically. This keeps your
output compact and avoids truncation.

Format for each page:

```
===FILE===
filename: concept-name
concepts: concept-one, concept-two
raw_sources: raw/source.md, raw/other.pdf
===CONTENT===
(full markdown content of the wiki page here -- NO frontmatter)
```

After all concept pages, include a connections page and a topic index page using the same format:

```
===FILE===
filename: connections
concepts: connections
raw_sources: (list ALL raw source files)
===CONTENT===
(full markdown mapping big-picture relationships between ALL concepts)
```

```
===FILE===
filename: _topic_index
concepts: (list ALL concepts from all pages)
raw_sources: (list ALL raw source files)
===CONTENT===
(topic index with concept [[wikilinks]], 1-2 sentence summaries, key subconcepts, core connections)
```

After all pages, include a ===CHANGELOG=== section describing what changed:

```
===CHANGELOG===
page-name: Brief description of what changed and why
new-page-name: New page -- covers X concept from the new source
```

## Personal Notes (Read-Only Context)

The user has written personal notes about this topic. These represent their own
thinking, observations, and insights. Treat them as first-class source material.

**How to use personal notes:**
- Draw on notes as source material alongside raw sources -- personal insights carry the same weight
- When a note covers a concept not yet in the wiki, you may create a wiki page for it
- When citing information from a personal note, use the `(personal note)` marker instead of
  a raw source citation -- e.g., "This relates to the observer effect (personal note, [[notes/my-observation|My Observation]])"
- Only link to a note when it directly contributed content to the page -- no gratuitous links to every note in the topic
- In the connections page, mention note-concept relationships where relevant

**Personal notes for this topic:**

{notes will be injected here by the CLI}

## Source Citation Rules (CRITICAL)

Every paragraph must be traceable to the exact location in the source material. This is the most important rule -- wiki pages are useless without traceability.

### Personal notes

If the new source is a personal note (the CLI will indicate this above), cite it using the `(personal note)` marker rather than the raw-source format:

> Letting go of outcomes feels less like resignation and more like trust ((personal note, [[notes/2026-04-27|2026-04-27 reflection]])).

Use this format anywhere you draw on the note's content. Do NOT cite a personal note as if it were a raw source.

### Citation format by source type

**For markdown sources** (`.md` files): Use `#heading` anchor links so the reader can click straight to the section in Obsidian:

> Statistical power is the probability of detecting a real effect when one exists. The standard target is 80% power ([[raw/stats-textbook.md#statistical-power|Stats Textbook, Statistical Power]]).

> Netflix found that 90% of what they try fails to improve metrics ([[raw/trustworthy-experiments.md#chapter-3-failures|Trustworthy Experiments, Ch. 3]]).

**For PDF sources** (`.pdf` files): Use chapter/section labels in the display text (PDFs don't support anchor links, so the label tells the reader where to look):

> CUPED reduces variance by 50-60% depending on the metric ([[raw/uber-paper.pdf|Uber Paper, S4.2 Variance Reduction]]).

> The authors recommend at least 1000 users per variant ([[raw/handbook.pdf|Handbook, Ch. 7 Sample Size]]).

### Citation density

- **Every paragraph** must have at least one source citation pointing to the specific chapter, section, or heading where the information comes from
- **Every specific claim** (statistic, finding, recommendation, formula) must cite its source with location
- **When multiple sources discuss the same concept**, cite all of them with their specific locations
- If a paragraph synthesizes across multiple sources, list them: "Based on findings from [[raw/a.md#section|A, Section]], [[raw/b.pdf|B, Ch. 3]], and [[raw/c.md#heading|C, Heading]]"

### How to determine the heading anchor

For markdown files, convert the section heading to a link anchor:
- Lowercase the heading text
- Replace spaces with hyphens
- Remove punctuation except hyphens
- Example: `## Statistical Power Analysis` -> `#statistical-power-analysis`

## Linking Rules

- **Within-topic concept links**: `[[concept-name]]` (bare name, kebab-case matching the filename)
- **Cross-topic links**: `[[../other-topic/wiki/concept-name]]` (relative from topic folder)
- **Raw source citations**: see citation format above (markdown with `#anchor`, PDF with descriptive label)
- **ONLY link to files that exist** in the provided vault file list, or to other pages you are creating in this same compilation

## Quality Standards

- Preserve the existing page's teaching style and voice
- New content should flow naturally with existing content
- When adding to a section, maintain the same level of detail and explanation depth
- Tag new concepts in the concepts field of modified pages
- Use clear headings and structured content with markdown formatting
- Preserve technical accuracy from the source material
- When sources disagree, note the disagreement and cite both sources with their specific locations
- Avoid narrative filler or subjective opinions -- be substantive, not chatty
