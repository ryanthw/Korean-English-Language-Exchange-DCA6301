# Task 074: Signup Terms of Service and Privacy Policy links go nowhere (D6KELE-82)

**Jira:** [D6KELE-82](https://dca-6301.atlassian.net/browse/D6KELE-82) (Bug) · **Relates to:** [D6KELE-34](https://dca-6301.atlassian.net/browse/D6KELE-34) (signup flow QA, PR #56) · **Owner / reporter:** Daniel Lim

This file copies the Jira ticket so the repo has the scope. Jira is the source if they ever disagree.

**Found by:** D6KELE-34 (signup flow QA), `docs/qa/signup-test-plan.md` step A14 (on branch `task/047-signup-qa`, PR #56).

**What happens:** On `/register`, the "I agree to the Terms of Service and Privacy Policy" checkbox is required to create an account, but both links are `href="#"` (`GG/Frontend/src/app/components/Register.tsx`). Clicking them does nothing, so learners agree to documents they can't read.

**Expected:** Both links open the actual documents (in English and Korean).

**Why it's a Bug and not a small fix:** the repo has no Terms of Service or Privacy Policy text. Someone has to write or obtain them (possibly with Dr. Kim / Georgia Tech), which is outside the QA ticket.

**Demo impact:** visible if anyone clicks the links during the final demo. Flagged to the team.

**Options:** (a) write short Terms/Privacy pages and link them; (b) until then, remove the links and keep plain text; (c) link an existing Georgia Tech privacy page if the client agrees.

**Related, same screens:** on `/login`, "Forgot password?" is also `href="#"` and "Remember me" has no effect (QA finding F9).
