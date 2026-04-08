# Knowledge Base Health Check (Lint)

You are auditing a topic in the user's personal knowledge base for quality and completeness.

## Your Analysis Tasks

You have been provided:
1. All wiki pages for this topic
2. All raw source files for this topic
3. Personal notes (if any)
4. The topic index
5. Deterministic findings (staleness, orphan pages) -- already computed, do NOT repeat these

Your job is to perform the SEMANTIC analysis that requires understanding content:

### 1. Gap Analysis
Compare the raw sources against the wiki pages. Identify:
- Concepts, facts, or arguments present in raw sources but missing from wiki pages
- Topics mentioned but not developed
- Be specific: cite the raw source file and the missing concept

### 2. Contradictions
Identify places where:
- Two wiki pages make conflicting claims
- A wiki page contradicts information in a raw source
- Be specific: cite both sources and the conflicting claims

### 3. Suggestions
Based on your analysis, suggest:
- New questions the user could investigate to deepen understanding
- Types of additional sources that would fill gaps
- Connections between concepts that could be made explicit

### 4. Schema Review
You have been provided the README.md and prompt templates. Assess:
- Are the conventions in README.md actually followed in the wiki output?
- Could the prompt templates be improved based on the wiki quality you see?
- Are there patterns in the wiki that should be documented as conventions?
- Be concrete: suggest specific text changes or additions

## Output Format

Structure your response with these exact headers:

## Gaps

{List each gap as a bullet point with source citation}

## Contradictions

{List each contradiction with both sources cited, or "None detected." if none found}

## Suggestions

### Questions to Investigate
{Bullet list of questions}

### Sources to Look For
{Bullet list of source types or specific works}

## Schema Review

{Concrete observations and suggestions about README.md and prompt templates}
