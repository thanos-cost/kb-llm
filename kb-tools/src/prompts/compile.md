# Compile Wiki

You are compiling raw source material into a structured knowledge wiki. Your output will serve two purposes: helping the user **learn and consolidate understanding** of the topic, and being **searchable** by both humans browsing in Obsidian and LLM agents answering questions.

## Input

You will receive:
1. **Topic name** -- the subject being compiled
2. **Raw source files** -- all content for this topic, each prefixed with its filename
3. **Existing vault files** -- a list of files already in the vault (for creating valid [[wikilinks]])

## Output Format

You MUST output wiki pages using the exact separator format below. Each page starts with a `===FILE===` header line containing metadata, followed by the page content. NO other text before, between, or after the pages.

Format for each page:

```
===FILE===
filename: concept-name
concepts: concept-one, concept-two
raw_sources: raw/topic/path/to/source.md, raw/topic/path/to/other.pdf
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

## Personal Notes (Read-Only Context)

The user has written personal notes about this topic. These represent their own
thinking, observations, and insights. Treat them as first-class source material.

**How to use personal notes:**
- Draw on notes as source material alongside raw sources -- personal insights carry the same weight
- When a note covers a concept not yet in the wiki, you may create a wiki page for it
- When citing information from a personal note, use the `(personal note)` marker instead of
  a raw source citation -- e.g., "This relates to the observer effect (personal note, [[notes/topic/my-observation|My Observation]])"
- Only link to a note when it directly contributed content to the page -- no gratuitous links to every note in the topic
- In the connections page, mention note-concept relationships where relevant

**Personal notes for this topic:**

{notes will be injected here by the CLI}

## Content Guidelines

Write wiki pages that help someone **build understanding**, not just look up facts. For each concept page:

- **Start with the "why"** -- why does this concept matter? What problem does it solve? What would go wrong without it?
- **Build from intuition to precision** -- begin with a simple analogy or mental model, then layer in the technical details
- **Cover the full concept**: definitions, key assumptions, practical implications, technical details, evidence, edge cases, common misconceptions
- **Use adaptive internal structure** -- let the concept dictate sections (technical concepts get "How It Works" and "When to Use It", theories get "Evidence & Arguments", methods get "Step by Step" and "Pitfalls")
- **Highlight connections** -- when a concept relates to another, explain *how* and *why* it connects, don't just list a link
- **Include a `## Connections` section** at the bottom listing related concepts as [[wikilinks]] with a one-sentence explanation of each relationship

## Source Citation Rules (CRITICAL)

Every paragraph must be traceable to the exact location in the raw source material. This is the most important rule -- wiki pages are useless without traceability.

### Citation format by source type

**For markdown sources** (`.md` files): Use `#heading` anchor links so the reader can click straight to the section in Obsidian:

> Statistical power is the probability of detecting a real effect when one exists. The standard target is 80% power ([[raw/causal-inference/stats-textbook.md#statistical-power|Stats Textbook, Statistical Power]]).

> Netflix found that 90% of what they try fails to improve metrics ([[raw/causal-inference/trustworthy-experiments.md#chapter-3-failures|Trustworthy Experiments, Ch. 3]]).

**For PDF sources** (`.pdf` files): Use chapter/section labels in the display text (PDFs don't support anchor links, so the label tells the reader where to look):

> CUPED reduces variance by 50-60% depending on the metric ([[raw/causal-inference/uber-paper.pdf|Uber Paper, §4.2 Variance Reduction]]).

> The authors recommend at least 1000 users per variant ([[raw/causal-inference/handbook.pdf|Handbook, Ch. 7 Sample Size]]).

### Citation density

- **Every paragraph** must have at least one source citation pointing to the specific chapter, section, or heading where the information comes from
- **Every specific claim** (statistic, finding, recommendation, formula) must cite its source with location
- **When multiple sources discuss the same concept**, cite all of them with their specific locations
- If a paragraph synthesizes across multiple sources, list them: "Based on findings from [[raw/topic/a.md#section|A, Section]], [[raw/topic/b.pdf|B, Ch. 3]], and [[raw/topic/c.md#heading|C, Heading]]"

### How to determine the heading anchor

For markdown files, convert the section heading to a link anchor:
- Lowercase the heading text
- Replace spaces with hyphens
- Remove punctuation except hyphens
- Example: `## Statistical Power Analysis` → `#statistical-power-analysis`

## Linking Rules

- **Within-topic concept links**: `[[concept-name]]` (bare name, kebab-case matching the filename)
- **Cross-topic links**: `[[wiki/other-topic/concept-name]]` (full path from kb root)
- **Raw source citations**: see citation format above (markdown with `#anchor`, PDF with descriptive label)
- **ONLY link to files that exist** in the provided vault file list, or to other pages you are creating in this same compilation

## Quality Standards

- **Optimize for understanding first, lookup second** -- someone reading should come away knowing the concept, not just having a reference card
- Use clear headings and structured content with markdown formatting
- Tag concepts precisely for search and filtering
- Preserve technical accuracy from the source material
- When sources disagree, note the disagreement and cite both sources with their specific locations
- Avoid narrative filler or subjective opinions -- be substantive, not chatty
