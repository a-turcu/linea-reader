# Word Alignment Test Results

## Summary

Successfully implemented and tested the simalign word alignment algorithm with Dutch-to-English translations.

## Test Case

**Source (Dutch):**
> Lang leek Ajax als een gewond dier richting de Klassieker te strompelen, waar een hongerig Feyenoord op ze stond te wachten.

**Translation 1 (Natural/Fluent):**
> For a long time Ajax looked like a wounded animal staggering towards the Classic, while a hungry Feyenoord was waiting for them.

**Translation 2 (Word-for-word/Literal):**
> Long seemed Ajax as a wounded animal towards the Classic to stagger, where a hungry Feyenoord on them stood to wait.

## Key Findings

### Translation 2 (Literal) - Nearly Perfect Alignment

The word-for-word translation shows **almost perfect 1-to-1 alignment**:

```
Lang       -> Long      (0,0)
leek       -> seemed    (1,1)
Ajax       -> Ajax      (2,2)
als        -> as        (3,3)
een        -> a         (4,4)
gewond     -> wounded   (5,5)
dier       -> animal    (6,6)
richting   -> towards   (7,7)
de         -> the       (8,8)
Klassieker -> Classic   (9,9)
te         -> to        (10,10)
strompelen -> stagger   (11,11)
waar       -> where     (12,12)
...
```

- **21 aligned word pairs** using mwmf method
- Clean sequential alignment pattern
- Very predictable due to maintained word order

### Translation 1 (Natural) - Complex Alignment

The natural translation shows **more complex alignment patterns**:

```
Lang       -> For       (0,0)
leek       -> time      (1,3)
leek       -> looked    (1,5)  ← one source word maps to multiple targets
Ajax       -> Ajax      (2,4)
als        -> like      (3,6)
een        -> a         (4,7)
gewond     -> wounded   (5,8)
...
```

- **24 aligned word pairs** using mwmf method
- Multiple Dutch words map to same English word
- Word order changes create complex patterns
- Harder to use for interlinear display

## Alignment Methods

simalign provides three methods:

1. **mwmf** (Match with Most Frequent): Most balanced approach
2. **inter** (Intersection): More conservative, fewer alignments
3. **itermax** (Iterative Maximum): Most aggressive, more alignments

## Implications for Extension

### Option 1: Use Word-for-Word Translation for Alignment
- Generate word-for-word translation specifically for alignment
- Use simalign to get precise word mappings
- Display natural translation separately
- **Pros**: Clean, predictable alignments
- **Cons**: Requires two translations per sentence

### Option 2: Current Dual Translation Approach
- Keep current system with thought-for-thought + word-for-word
- No alignment needed
- Simpler, faster, no ML dependencies
- **Pros**: Lightweight, already implemented
- **Cons**: No word-level mapping

### Option 3: Hybrid Approach
- Use word-for-word translation for interlinear alignment
- Use simalign to map Dutch words to English equivalents
- Show thought-for-thought as reference
- **Pros**: Best of both worlds
- **Cons**: Most complex implementation

## Technical Details

- **Model**: mBERT (bert-base-multilingual-cased)
- **Dependencies**: simalign, transformers, torch, numpy
- **Performance**: ~30-40 seconds for model loading + alignment
- **Accuracy**: Very high for literal translations, good for natural translations

## Recommendation

The word-for-word translation provides **much cleaner alignments** and would work well for an interlinear reader. If we want word-level alignment in the extension, using simalign with the word-for-word translation is the way to go.

However, this adds significant complexity (Python backend, ML model, processing time). The current dual translation approach is simpler and may be sufficient for language learning purposes.
