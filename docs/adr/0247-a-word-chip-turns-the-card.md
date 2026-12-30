---
summary: Accepted 28.12.2026. Behind `wordChips`, a tap on a Word Chip (Category, part of speech, register label, Synonym) turns the Word's card to a Card back; a Synonym no longer opens its Word at once; one chip hops once a visit after 1 s of rest, on about one card in five after 3 opened chips; with Reduce Motion it glows instead; the count stays on the device.
---

# A tap on a Word Chip turns the card

Status: **accepted** by the owner on 28.12.2026 (variant «В», «Картка перевертається»).

**Why.** The chips on a Word's card («Техніка», «ім., ч. р.», «діал.») name things a reader may not know, and nothing answered a tap. A Synonym opened another card at once, so the reader lost the Word they were on, and a Synonym SLOVO has no Word for did nothing.

## Decision

**The Card back.** With the Feature Switch `wordChips` on, the Category, the part of speech with gender, each register label and each Synonym are Word Chips on the Feed's card, in a list's Feed and on the Entry screen. A tap turns the card in place to a Card back that says what the chip means and lists up to 3 more live Words of the same Category that share it. The front keeps its tab. While the back shows, the card takes no Knowledge Mark. When the reader takes the Category out of the Mix from its back, the card stays in the Feed, today's Word of the Day too, until the reader moves to another card or hides the Word; the cards ahead follow the Mix at once (owner, 28.12). Antonyms stay plain text. Off, the card is as it was.

**Synonyms.** A Synonym chip turns the card too: the back shows the Word's meaning, and «Відкрити картку» opens it. Reading it there writes nothing and makes nothing Seen. For a Synonym SLOVO has no Word for, the back offers to write it down as an Own Word, while `ownWords` is on.

**The Chip hop.** One chip hops once a visit of a card, after 1000 ms with no touch, scroll, Recording or sheet. The first kind present hops: dialectal, archaic, Category, Synonym; the part of speech, a bookish and a colloquial label never do. The kind that hopped last is passed over while another can hop. A touch during a hop ends it for the visit. After 3 opened chips a hop comes on about one card in five, drawn once a visit. With Reduce Motion the same chip, as often, lights up once at its edge and ground and fades instead: nothing moves, and the reader still learns that it answers a tap (owner, 28.12).

**The count.** `feed.wordChipsOpened` counts opened chips up to 3 and stays on the device: it is a hint's state, as `feed.gesturesHintShown` is, and no other device needs it.

## Considered Options

- **A sheet or a popover over the card**: rejected by the owner for the turn, which has the most room for a picture, a text and Words.
- **Keep a Synonym opening its Word at once**: rejected. Chips that look alike would do two different things.
- **Sync the count**: rejected. The worst case is a few more hops on a second device.
