import db from "../../models/index.js";
import { findMatches } from "../../Service/matchingService.js";

const MAX_MATCHES = 10;

const sameText = (a, b) =>
  a != null && b != null && String(a).trim() !== "" && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/**
 * Partners matching the optional `criteria` ({ zodiac, mbti }) first, each group still in score
 * order. The criteria only re-rank (task 028, plan D6): the score is the Matchmaking Service's,
 * the same one Discover shows for this pair.
 */
export function rankByCriteria(matches, criteria = {}) {
  const wanted = [
    ["zodiac", criteria.zodiac],
    ["mbti", criteria.mbti],
  ].filter(([, value]) => value != null && String(value).trim() !== "");
  if (wanted.length === 0) return matches;
  const fits = (m) => wanted.every(([field, value]) => sameText(m[field], value));
  return [...matches.filter(fits), ...matches.filter((m) => !fits(m))];
}

const hasReason = (match, key) => (match.reasons || []).some((r) => r.key === key);

/**
 * Only partners you can actually exchange languages with (task 042, PR #34 review): full swaps
 * first, then one-way fits, each group still in score order. Scores are unchanged (the
 * Matchmaking Service's, as on Discover), but goal and style alone can outscore a swap, so
 * ranking by score would let same-language candidates fill the list.
 */
export function languageFitFirst(matches) {
  const swaps = matches.filter((m) => hasReason(m, "languageSwap"));
  const oneWay = matches.filter((m) => !hasReason(m, "languageSwap") && hasReason(m, "languageOneWay"));
  return [swaps, oneWay];
}

/**
 * Partner Matching Tool (AI Assistant). Suggests practice partners from the Matchmaking
 * Service (task 028, D6KELE-30): Discover's candidates, score and reasons (visible profiles
 * only; no friends, pending requests or pairs in their re-add cooldown), limited to partners with
 * a language fit, swaps first (task 042). Optional `criteria.zodiac` / `criteria.mbti` (from the
 * user's message) put matching partners first within each group.
 */
export async function partnerMatching(args) {
  try {
    const { userId, criteria = {} } = args;

    if (!userId) {
      return {
        error: "userId is required",
      };
    }

    const numericUserId = typeof userId === "string" ? parseInt(userId, 10) : userId;
    if (isNaN(numericUserId)) {
      return {
        error: "Invalid userId",
        details: `userId must be a number, got: ${userId} (type: ${typeof userId})`,
      };
    }

    // The viewer's interest names (for "shared interests") and account (for the reply's header).
    const [user, userAccount] = await Promise.all([
      db.UserProfile.findOne({
        where: { id: numericUserId },
        include: [{ model: db.Interest, through: { attributes: [] }, attributes: ["id", "interest_name"] }],
      }),
      db.UserAccount.findByPk(numericUserId),
    ]);
    if (!user) {
      return {
        error: "User profile not found",
        details: `No profile found for userId: ${numericUserId}`,
      };
    }
    if (!userAccount) {
      return {
        error: "User account not found",
        details: `No account found for userId: ${numericUserId}`,
      };
    }

    const { matches } = await findMatches(numericUserId, { sort: "best_match" });
    const myInterests = new Set((user.Interests || []).map((i) => i.interest_name));
    const groups = languageFitFirst(matches);
    const fits = groups.flat();
    const ranked = groups.flatMap((group) => rankByCriteria(group, criteria)).slice(0, MAX_MATCHES);

    return {
      success: true,
      user: {
        userId: user.id,
        name: `${userAccount.firstName} ${userAccount.lastName}`,
        nativeLanguage: user.native_language,
        targetLanguage: user.target_language,
        commitmentLevel: user.commitment_level,
        learningGoal: user.learning_goal,
        communicationStyle: user.communication_style,
      },
      matches: ranked.map((match) => ({
        userId: match.id,
        firstName: match.firstName,
        lastName: match.lastName,
        age: match.age,
        gender: match.gender,
        profession: match.profession,
        nativeLanguage: match.native_language,
        targetLanguage: match.target_language,
        targetLanguageProficiency: match.target_language_proficiency,
        mbti: match.mbti,
        zodiac: match.zodiac,
        learningGoal: match.learning_goal,
        communicationStyle: match.communication_style,
        commitmentLevel: match.commitment_level,
        sharedInterests: String(match.interestNames || "")
          .split("||")
          .filter((name) => name && myInterests.has(name)),
        compatibilityScore: match.score,
        reasons: match.reasons,
      })),
      totalMatches: fits.length,
    };
  } catch (error) {
    console.error("partnerMatching error:", error);
    return {
      error: "Failed to find matches",
      details: error.message,
    };
  }
}
