# Handoff: proofread new words (2026-12-25)
Branch review/2026-12-25-proofread-new-words. Scratch tools in /tmp/claude-0/s/356450402392/scratchpad (lost on container restart: then rebuild from the brief).
- portions: work/portions/pNN.json (38 x ~40 Words); briefs: work/briefs/pNN.txt (proofread), pNN.v.txt (verify).
- tools/status.sh shows state; tools/mkverify.py pNN builds the verify input; tools/merge.py writes verified.json + stats.json.
- Per portion: proofread agent (fable, "Read <brief> and do exactly what it says") -> mkverify -> sed PNN in tools/verify-brief.txt -> verify agent. Max 5 agents at once.
- Commit+push after every 10 verified portions; at the end merge.py, report.md, commit "chore: DONE proofread new words".
- State (19:5x UTC): proofread p01-p29 done (p30, p31 running); verified p01-p20; verifiers now run per 3 portions: tools/vgroup.sh pA pB pC -> work/briefs/vg-pA.txt. Left: p32-p38, verify p21-p38, report.md.
- If the scratchpad is lost: refetch the snapshot, take the ids from the brief, rebuild with build_portions.py (copy kept in the scratchpad tools only).
