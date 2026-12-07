# LangMatch: Korean–English Language Exchange

LangMatch is a web app that pairs Georgia Tech students learning Korean with Korean university students learning English. Learners build a profile, find a compatible partner, chat, make video calls, play language games, and practice with an AI tutor when no partner is online.

| | |
|---|---|
| **Current release** | [Version 6.0.0](#version-600-fall-2026) (Fall 2026) |
| **Install it** | **[Install Guide](Install_Guide.md)** |
| **Live site** | https://languagematchmaker.modlangs.gatech.edu |
| **Client** | Dr. Yongtaek Kim, Georgia Tech School of Modern Languages |
| **Team** | DCA-6301: Brock Stoller, Ryan Walker, Daniel Lim, Davis Ryan |

## Contents

- [Documentation](#documentation)
- [Release notes](#release-notes)
  - [Version 6.0.0](#version-600-fall-2026): [new features](#new-features), [bug fixes](#bug-fixes), [known bugs and missing functionality](#known-bugs-and-missing-functionality), [handoff notes](#handoff-notes)
  - [Previous releases](#previous-releases)
- [Technology and repository layout](#technology-and-repository-layout)
- [Support](#support)

## Documentation

| Document | Use it to |
|---|---|
| [Install Guide](Install_Guide.md) | Download, install, run, and troubleshoot LangMatch |
| [Detailed Design Document (PDF)](docs/LangMatch_Detailed_Design_Document_v2.pdf) | Understand the architecture, data design, and security design |
| [Developer documentation](docs/README.md) | Find the feature specs, API, data model, and test instructions |
| [Build and deploy (Plesk)](docs/development.md#build-and-deploy-plesk) | Update the live site on Georgia Tech hosting |
| [Version 5 design document (PDF)](DCC-6118_Detailed%20Design.pdf) | Look up the previous team's design |

---

# Release notes

## Version 6.0.0 (Fall 2026)

This release adds an AI tutor with voice, a writing journal, a home dashboard, and better partner matching to version 5.0.0. It also replaces the login system with a secure one. It is tagged `sprint-3-release` in this repository and was deployed to the live site on December 6, 2026.

### New features

**AI Tutor**
- Practice a conversation in Korean or English at any time, in free conversation or a role-play scenario such as ordering at a café or a job interview.
- See corrections beside your own messages, explained in your native language.
- End a session to get a summary with new vocabulary, common mistakes, and tips.
- Review new words in a vocabulary list that marks the ones you have mastered.
- Reopen or delete past sessions, or turn off saved history for a session.
- Earn XP for practice (up to 100 tutor XP per day).

**Voice conversation with the tutor**
- Tap the microphone and speak. Your words appear as text and are sent automatically.
- Hear the tutor's replies read aloud, with replay and mute controls.
- LangMatch never receives or stores tutor audio. The browser converts speech to text, and some browsers, such as Chrome, do this on the browser company's servers.

**Writing Journal**
- Write a short entry each day in the language you are learning. Drafts save automatically.
- Check your writing with AI up to 3 times a day. You get a corrected version and up to 5 notes in your native language.
- Read or delete past entries. Only you can see them.
- Your first check of the day counts toward your streak and earns 10 XP.
- Open it from the Home Dashboard or the AI Tutor page.

**Home Dashboard**
- See your level, XP, streak, words learned, friends, and badges on one page.
- View practice trends for 7 days, 30 days, or all time.
- See upcoming calls, and accept or decline friend requests, challenges, and team invites in place.
- Get suggestions for what to practice next, and a feed of recent activity.

**Partner matching**
- Discover, the dashboard, and the AI Assistant now use one scoring method, so a pair gets the same score everywhere.
- Matching now considers overlapping weekly availability and an optional, private preferred partner gender. The preference affects ranking only and never hides anyone.
- Maintainers can adjust the scoring weights in `GG/Backend/config/profile-matching.json` without changing code.

**Conversation starters**
- 90 starters in 10 topics are available in chat and from a button in video calls.

**Games**
- A new Quests view shows individual quests, which now advance when you finish a solo game.

**Look and usability**
- Light, Dark, and System themes.
- The site language follows your native language: English speakers see English and Korean speakers see Korean. This replaces the language button.
- Consistent colors, and layouts checked from 360 px phones to desktop.
- Terms of Service and Privacy Policy pages linked from sign-up.

**Security and privacy**
- Logins use secure server-side sessions, and users can act only on their own data.
- Daily AI limits per user (by default, 50 tutor messages, 3 journal checks, and 20 other AI requests) protect the free AI quota.

### Bug fixes

**Accounts and privacy**
- The server trusted the user ID sent by the browser, so a modified browser could read or change another user's data. Identity now comes from the login session.
- Logging out could log out a different user.
- Some requests returned other users' email addresses, password hashes, or private profile fields.
- Sign-up rejected names without a space, such as "김민수".
- Login and sign-up errors were shown only in English or as raw server text.
- Saving interests during profile creation failed on the live site.
- Profile dropdown options stayed in English when the site was in Korean.
- The server's login response revealed whether an email had an account.

**Matching and friends**
- A declined person could send another friend request immediately. There is now a 24-hour wait.
- Discover counted every click as a match. It now counts friend requests that were sent.
- Friend badges were counted from the wrong records and were not awarded when a request was accepted.

**Chat, calls, and scheduling**
- One failed request could stop the whole server.
- The setting that controls AI access to a chat could not be changed.
- Opening Calls & meetings could overwrite or erase saved availability.
- An unanswered call invite stayed active after the caller left.
- The AI Assistant could not schedule meetings on Linux servers.
- Some dates and times were wrong because of time zone handling.
- Chat automatically translated messages. It now shows them exactly as sent.

**AI features**
- Pronunciation help in the AI Assistant did not work on the live site.
- The AI Assistant and translator showed technical error messages. They now show clear messages in both languages.
- The AI Assistant recorded users' messages and other users' names in the server log.
- Very large voice recordings could overload the server. They are now limited to 10 MB.
- Tutor requests failed when the backup AI model was slow to respond.

**Layout and errors**
- Pages that failed to load could look empty or show technical text. They now explain the problem and offer a retry.
- An unknown address or page error showed a developer screen. There is now a proper error page.
- On small screens, some call controls, sign-up fields, and pop-up buttons were out of reach.
- Long words or links in chat pushed the page sideways.

### Known bugs and missing functionality

Codes such as D6KELE-119 are the team's Jira ticket numbers.

#### Known bugs

| Area | Problem | Workaround |
|---|---|---|
| Video calls | The conversation starter pop-up can cover the partner's video (D6KELE-119). | Close the pop-up after choosing a starter. |
| Video calls | The label for the conversation starter button appears off-screen (D6KELE-120). | Use the speech-bubble button with a question mark. |
| Chat | Messages over 255 characters can fail to send. | Split long messages. |
| Access | In version 5, users in Korea reported trouble reaching the site. This has not been retested. | Try another network. |

#### Limitations

- **Voice was tested only in desktop Chrome.** Edge and Safari may work. Firefox users can type instead.
- **Korean speech recognition makes mistakes.** In our Chrome test, English sentences were exact in 10 of 10 runs, but only 1 of 5 Korean sentences was exact. Sentences that mix both languages are often misheard.
- **The free AI quota is shared by the whole site.** We estimate it supports about 40 learners a day, or about 80 with the backup model, at one 10-message session each. When it runs out, AI features pause until the quota resets.
- **The Writing Journal has automated tests, but no completed manual test is recorded.**
- **Some checks need real devices or live calls.** The on-screen keyboard on phones, calls on a phone held sideways, and conversation starters during a connected call have not been tested.

#### Planned or promised, but not in this release

| Functionality | Status |
|---|---|
| Reasons shown with each match | The server calculates them, but Discover does not display them. |
| Languages other than Korean and English | Not started. This was a stretch goal. |
| Password reset and "Remember me" | Not working. Both appear on the login page. |
| Limit on repeated failed logins | Not built. |
| Comments and ratings after a call; call transcripts | Server code remains from earlier versions, but the current site has no page for them. |
| AI assistant inside video calls (requested by Dr. Kim in version 5) | Not started. |

#### Maintenance issues

- Database migrations do not work on an empty database. Import the supplied SQL file first, as the [Install Guide](Install_Guide.md#4-set-up-the-database) explains.
- The supplied SQL file contains sample names and emails from the previous team's database. Replace them with invented data before making this repository public.
- The frontend type check reports errors inherited from version 5. They do not prevent the app from building.
- Security updates were applied where possible, but some backend packages (`mysql2`, `multer`, `zod`, `nodemon`) still have advisories that need major version upgrades.

### Handoff notes

Before the team steps away, these items need an owner:

1. **AI and video accounts.** The live site uses Google AI Studio and Agora accounts owned by the student team. Transfer them, or create new ones and replace the keys in Plesk.
2. **Old keys.** Version 5 stored keys in this repository's history. The live site no longer uses them, but the old keys and credentials still need to be revoked (D6KELE-72).

---

## Previous releases

These notes are kept from earlier teams. Some features and issues have since changed; version 6.0.0 above describes the current state.

### Version 5.0.0

#### New Features
* **Plesk deployment**: Website is fully deployed on the GaTech Plesk hosting at `https://languagematchmaker.modlangs.gatech.edu`.
* **Complete UI overhaul**: Redesigned for a cleaner, more intuitive experience on both desktop and mobile.
* **Gamification**: Three language-learning games (term matching, grammar quiz, pronunciation drill) with profile XP/levels, badges, 1-on-1 challenge mode, and team battle mode.
* **Bidirectional quiz banks**: Quizzes auto-select the correct question set based on the user's `target_language`. Users learning Korean see Korean prompts; users learning English see English prompts. A "Learning: X" badge surfaces in the quiz UI to confirm which bank loaded.
* **Enhanced profile customization**: Preferred learning style, profile image upload, interests list, commitment level, MBTI, zodiac, age, gender, profession, and time zone.
* **Discover (dating-app-style matchmaking)**: A new Tinder-inspired flow that surfaces one potential language partner at a time. A compatibility algorithm scores each candidate against the viewer's profile — weighting shared interests, learning goal, communication style, profession, gender preference, age proximity, and matching native/target language pair — so the highest-affinity partners appear first. Users send a friend request or skip, just like swiping right or left.
* **Communication**: Friend video calls powered by the Agora SDK, text messaging, and personalized postcards.
* **AI Chat assistant**: Powered by Google Gemini with starter prompts and partner-recommendation suggestions.
* **In-site translator**: One-click toggle between English and Korean for most UI strings; standalone translator page powered by Gemini.
* **Scheduler**: View overlapping availability with friends and schedule meetings normalized to time zones.

#### Bug Fixes
* Translator now correctly translates user-entered text rather than the placeholder.
* Logout button now shows a confirmation popup to prevent accidental logouts.
* Profile XP, level, and badges update immediately after game results are submitted.
* Profile image now displays consistently across all pages.
* Chat translation only fires when the message language differs from the active site language.

#### Known Issues / Outstanding
* Discover page UI can clip on uncommon screen resolutions.
* Some text strings (notably in the AI Chat) are not picked up by the translation tool.
* Users physically located in Korea have reported connectivity issues reaching the Plesk-hosted site.
* Free Google Gemini plan has daily rate limits; the API key is stored server-side in `GG/Backend/.env`.
* Video calls require an Agora project (`AGORA_APP_ID`, optionally `AGORA_APP_CERTIFICATE`) configured in `GG/Backend/.env`.
* Comments cannot yet be submitted for a partner after a practice session.

#### Future Improvements (post-handoff)
* **In-call AI assistant** (Dr. Kim's request): an AI tutor that lives inside the Agora video call and can answer questions, offer translations, and prompt practice activities in real time during a session.

---

### Version 4.0.0

#### Features
* Users can set zodiac sign, interests, available times, and default time zone at profile creation. Edit Profile preloads previously selected attributes.
* Find Friends page supports filtering by zodiac, MBTI, interests, and availability.
* Scheduler page shows friends' overlapping availabilities and supports creating/deleting meetings.
* Post-call rating system: rate practice partners; an aggregate average is exposed via User Ratings.
* Recorded video calls produce a transcript accessible via the Transcripts page.
* AI Chat Assistant suggests partners by compatibility (interests, age, gender, proficiency), summarizes session transcripts by ID, schedules meetings (time-zone normalized), and answers general language-learning questions.

#### Bug Fixes
* Removed deprecated `friends_list` (local-storage based) in favor of the `FriendsModel` DB table.
* VideoRoom now displays both participants' video feeds.
* Translator UI re-centered with a Google-Translate-like layout.
* "Add to Friends" button moved for visibility on Find Friends; general UI polish.

#### Outstanding Issues at 4.0.0
* Cannot submit comments for the other user after a practice session.
* Video calls relied on a manually pasted invite link at this version; Agora SDK integration arrived in 5.0.0.
* Free Gemini plan has rate limits; API token was hardcoded at the time.

---

### Version 3.0.0

#### Features
* Users can set MBTI, available dates/times, and profile visibility.
* Set Profile page accessible from the dashboard for ongoing edits.
* Find Friends page lists users whose visibility is set to "show."
* Sort/filter Find Friends by name or demographic attribute (age, personality type).
* Matchmaking shows a compatibility score between the viewer and each listed user.
* Friends List page (view + remove).
* Add friends from post-call screen or Find Friends.
* Multiple chat rooms within video calls.
* Audio/video preferences.
* Translated transcript box during video calls.
* Post-call comments, ratings, and proficiency analysis.

---

### Version 2.0.0

#### Features
* Logout / re-login flow.
* Expanded profile fields: language proficiency, hobby, profession.
* Matched users can join a virtual video conference room.
* Mute self and hide own video.
* English ↔ Korean translator page.

---

### Version 1.0.0

#### Features
* Account registration and login.
* Personalized profile creation.
* Matchmaking by user-stated needs.
* Friends visible on dashboard.
* Friend chat.

#### Bug Fixes (cumulative through 1.0.0–3.0.0)
* App now clonable from GitHub.
* Overall UI updates.
* Added/fixed missing or faulty back buttons.
* App no longer crashes on logout-then-login.
* Find Friends search is case-insensitive.
* Removed legacy friends list from dashboard.
* Friends list backed by MySQL.
* Fixed video display and audio failures during calls.
* Multi-user video call testing now works.
* Post-call screen auto-fetches the most recent chat partner.

#### Known Issues at 3.0.0
* AI-enhanced speaking and listening games not yet implemented.
* Back button styling inconsistent on Post Video Call.
* A blank user occasionally appeared in the friends list after adding from Post Video Call.

---

## Technology and repository layout

| Part | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Radix UI |
| Backend | Node.js 22, Express, Sequelize |
| Database | MySQL 8 |
| AI | Google Gemini API |
| Voice | Web Speech API (in the browser) |
| Video calls | Agora |
| Hosting | Georgia Tech Plesk |

```
Korean-English-Language-Exchange-DCA6301/
├── GG/
│   ├── Backend/                      # API server (port 8080)
│   ├── Frontend/                     # Web app (development port 5173)
│   └── socket/                       # Old chat server, no longer used
├── docs/                             # Design document and developer documentation
├── database-import-all-in-one.sql    # Starting database, used by the Install Guide
├── docker-compose.yml                # Optional local MySQL
├── Install_Guide.md
└── README.md
```

## Support

To report a bug or ask a question, open an issue in this repository. Include what you did, what you expected, what happened, and your browser.
