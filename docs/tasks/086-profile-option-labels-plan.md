# Task 086: Korean labels for the profile dropdowns (D6KELE-117)

Jira: [D6KELE-117](https://dca-6301.atlassian.net/browse/D6KELE-117) (Bug). Found as **F4** in `docs/qa/signup-test-plan.md` (D6KELE-34). Bilingual UI rule: `docs/design/ui-spec.md`.

## Problem

In the Korean UI, `/create-profile` and `/edit-profile` showed Korean field labels but English dropdown options. Both components had the same 11 plain-English option arrays.

## Change

- New `GG/Frontend/src/app/constants/profileOptions.ts`: the 11 arrays, moved out of `CreateProfile.tsx` and `EditProfile.tsx` (they were identical) so the Korean wording lives in one place. Each option is `{ value, en, ko? }`; `optionLabel(o, t)` returns `t(en, ko)`, or `en` when there's no `ko`.
- Both components import the arrays and render `optionLabel(o, t)`. Gender keeps using `genderLabel()`.
- **Stored values are unchanged**: `value` is the same English string as before.
- Proficiency Korean reuses the dashboard's wording (`dashboard/profileSummary.ts`).

## Decisions (Ryan Walker, ticket owner, 2026-12-02)

1. **Kept as codes (no Korean label): the 16 MBTI types and "UTC".** Everything else is translated, including zodiac signs and the city time zones (e.g. 미국 동부 (뉴욕), 서울).
2. **All new Korean labels are drafts for Dr. Kim's review**, like the other new Korean copy.

## Draft Korean labels for review

| Dropdown | Korean |
| --- | --- |
| Languages | 영어, 한국어 |
| Level | 초급, 초중급, 중급, 상급, 유창 |
| Profession | 학생, 교육, 공학, 소매·유통, 금융, 법률, 의료, 과학자 |
| Zodiac | 양자리, 황소자리, 쌍둥이자리, 게자리, 사자자리, 처녀자리, 천칭자리, 전갈자리, 사수자리, 염소자리, 물병자리, 물고기자리 |
| Time zone | UTC, 미국 동부 (뉴욕), 미국 중부 (시카고), 미국 산악 (덴버), 미국 서부 (LA), 런던, 파리, 서울, 도쿄 |
| Visibility | 공개, 비공개 |
| Learning goal | 유창한 회화, 비즈니스/업무, 여행 준비, 학업, 문화 이해, K-pop/K-드라마 팬 |
| Communication style | 주로 텍스트, 음성/영상 선호, 혼합, 가볍고 재미있게, 체계적/격식 있게 |

## Out of scope (follow-up)

`ViewProfile.tsx` (and the older `Profile.tsx`) display the stored English values as-is in the Korean UI (profession, zodiac, time zone, learning goal, communication style). They could reuse `optionLabel` from `profileOptions.ts`.

## Tests

- `src/app/constants/profileOptions.test.ts`: stored values match the pre-086 lists exactly; every option except MBTI, UTC and gender has a Korean label; `optionLabel` follows the UI language.
- Manual, 360 px, EN and KO: `/create-profile` and `/edit-profile` (see the PR for results).

## Deploy impact

None: frontend-only, no new dependency.
