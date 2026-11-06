# Spec-Kit review and clarifications

Spec 030 was previously the active .specify feature. This isolated branch switches the pointer to Spec 033 for implementation. Specs 030 and 032 and their unfinished tasks are preserved unchanged.

Findings from code: picker paid path returns false for any refusal, then renders a generic error while phone/category sheets may open behind it. Free fallback closes picker and calls plain doJoin which does not claim remembered position. AddPhoneToJoinSheet then resumes plain doJoin, losing the selected lineup spot. WhatsApp share CTA resides inside host-only HostToolsSection. Payment UI is a section below the pitch rather than the immediate next step.

Clarifications resolved with conservative defaults: no full onboarding redirect; phone required when DB asks, category required only by restricted session policy; new player retains selected spot; successful paid roster join is not payment approval; no artificial QR pass; WhatsApp group link cannot pre-fill group text.

Coverage matrix: FR01→T02, FR02→T02/T07, FR03→T03/T07, FR04→T03, FR05→T04, FR06→T05/T06, FR07→T07/T08. No orphan P0 requirement. Two screenshot P1 issues may remain separate from the initial P0 joining repair, clearly marked if unimplemented.

Skill instructions loaded from .claude/skills/spec-specify, spec-clarify, spec-plan, spec-tasks, spec-analyze, spec-implement, spec-converge. This does not mean every required run/verification has completed.

## Phase A consistency and clarifications

New slot labels are presentation-only. Existing database lineup keys PIVO, ALA, ALA2, FIXO, GK remain unchanged to preserve active positions and WhatsApp data.

Open-Meteo supports hourly precipitation probability and apparent temperature, with separate air-quality PM2.5/AQI products; indoor venue conditions cannot be inferred from outside air. OSM attribution is mandatory and must remain readable.
Sources: https://open-meteo.com/en/docs ; https://open-meteo.com/en/docs/air-quality-api ; https://operations.osmfoundation.org/policies/tiles/ .

Task map: A01 for comments 1,2,3,11,12; A02/A03 for 4,15; A04 for 5,6; A05 for 7,8; A06 for 9; A07 for 10; A09 for 13; A08 for 14. No orphan user screenshot comment. Remaining provider/mobile tests cannot be claimed from source alone.
