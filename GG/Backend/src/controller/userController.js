import userService from '../Service/userService.js';
import { validateProfileCustomizationFields, validatePreferredPartnerGender } from '../Service/profileValidation.js';
import { startUserSession, endUserSession } from '../config/session.js';

/** UserAccount.firstName / lastName are VARCHAR(255). */
const MAX_NAME_LENGTH = 255;

let handleLogin = async (req, res) => {
    try {
        let email = req.body.email;
        let password = req.body.password;
        if (!email || !password) {
            return res.status(400).json({
                errorCode: 1,
                message: "Missing username or/and password",
            });
        }
        let userData = await userService.handleUserLogin(email, password);
        if (userData.errCode === 0 && userData.id != null) {
            await startUserSession(req, userData.id);
        }

        return res.status(200).json({
            errorCode: userData.errCode,
            message: userData.errMessage,
            id: userData.id,
            user: userData.user ? userData.user : {},
        });
    } catch (err) {
        console.error("handleLogin:", err);
        return res.status(500).json({
            errorCode: 1,
            message: err.message || "Login failed (server error).",
        });
    }
};

let handleRegister = async (req, res) => {
    try {
        let firstName = req.body.firstName;
        let lastName = req.body.lastName;
        let email = req.body.email;
        let password = req.body.password;
        if (!email || !password) {
            return res.status(400).json({
                errorCode: 1,
                message: "Missing username or/and password",
            });
        }
        // One-word names are allowed (most Korean names are typed without a space, and the
        // profile form already accepts them), so only the first name is required (D6KELE-34).
        firstName = firstName == null ? "" : String(firstName).trim();
        lastName = lastName == null ? "" : String(lastName).trim();
        if (firstName === "") {
            return res.status(400).json({
                errorCode: 1,
                message: "First name is required.",
            });
        }
        // Longer values would hit the VARCHAR(255) columns and fail as a database error.
        if (firstName.length > MAX_NAME_LENGTH || lastName.length > MAX_NAME_LENGTH) {
            return res.status(400).json({
                errorCode: 1,
                message: `Names can be at most ${MAX_NAME_LENGTH} characters.`,
            });
        }
        let save = true;
        let userData = await userService.handleUserRegister(
            firstName,
            lastName,
            email,
            password,
            save
        );
        if (userData.errCode === 0 && userData.id != null) {
            await startUserSession(req, userData.id);
        }
        console.log(userData.id);

        return res.status(200).json({
            errorCode: userData.errCode,
            message: userData.errMessage,
            id: userData.id,
            user: userData.user ? userData.user : {},
        });
    } catch (err) {
        console.error("handleRegister:", err);
        return res.status(500).json({
            errorCode: 1,
            message: err.message || "Registration failed (server error).",
        });
    }
};

let handleProfileCreation = async (req, res) => {
    try {
        let native_language = req.body.native_language;
        let target_language = req.body.target_language;
        let target_language_proficiency = req.body.target_language_proficiency;
        let age = req.body.age;
        let gender = req.body.gender;
        let profession = req.body.profession;
        let mbti = req.body.mbti;
        let zodiac = req.body.zodiac;
        let default_time_zone = req.body.default_time_zone;
        let visibility = req.body.visibility;
        let learning_goal = req.body.learning_goal;
        let communication_style = req.body.communication_style;
        let commitment_level = req.body.commitment_level;
        let preferred_partner_gender = req.body.preferred_partner_gender;
        let bio = req.body.bio;
        let id = req.body.id;
        if (bio != null && String(bio).length > 2000) {
            return res.status(400).json({
                errorCode: 2,
                message: 'bio must be 2000 characters or less',
                validationErrors: ['bio too long'],
            });
        }
        const pv = validateProfileCustomizationFields(
            { learning_goal, communication_style, commitment_level },
            { requireAll: true }
        );
        const validationErrors = [...pv.errors, ...validatePreferredPartnerGender(preferred_partner_gender).errors];
        if (validationErrors.length > 0) {
            return res.status(400).json({
                errorCode: 2,
                message: validationErrors.join(' '),
                validationErrors,
            });
        }
        let save = true;
        let userData = await userService.handleProfileCreation(
            id,
            native_language,
            target_language,
            target_language_proficiency,
            age,
            gender,
            profession,
            mbti,
            zodiac,
            default_time_zone,
            visibility,
            learning_goal,
            communication_style,
            commitment_level,
            bio,
            save,
            preferred_partner_gender
        );
        return res.status(200).json({
            errorCode: userData.errCode,
            message: userData.errMessage,
            user: userData.user ? userData.user : {},
        });
    } catch (err) {
        console.error("handleProfileCreation:", err);
        return res.status(500).json({
            errorCode: 1,
            message: err.message || "Profile creation failed (server error).",
        });
    }
};

let handleProfileUpdate = async (req, res) => {
    try {
        let native_language = req.body.native_language;
        let target_language = req.body.target_language;
        let target_language_proficiency = req.body.target_language_proficiency;
        let age = req.body.age;
        let gender = req.body.gender;
        let profession = req.body.profession;
        let mbti = req.body.mbti;
        let zodiac = req.body.zodiac;
        let default_time_zone = req.body.default_time_zone;
        let visibility = req.body.visibility;
        let learning_goal = req.body.learning_goal;
        let communication_style = req.body.communication_style;
        let commitment_level = req.body.commitment_level;
        let preferred_partner_gender = req.body.preferred_partner_gender;
        let bio = req.body.bio;
        let first_name = req.body.first_name;
        let last_name = req.body.last_name;
        let id = req.body.id;
        if (bio != null && String(bio).length > 2000) {
            return res.status(400).json({
                errorCode: 2,
                message: 'bio must be 2000 characters or less',
                validationErrors: ['bio too long'],
            });
        }
        const pv = validateProfileCustomizationFields({ learning_goal, communication_style, commitment_level });
        const validationErrors = [...pv.errors, ...validatePreferredPartnerGender(preferred_partner_gender).errors];
        if (validationErrors.length > 0) {
            return res.status(400).json({
                errorCode: 2,
                message: validationErrors.join(' '),
                validationErrors,
            });
        }
        let userData = await userService.handleProfileUpdate(
            id,
            native_language,
            target_language,
            target_language_proficiency,
            age,
            gender,
            profession,
            mbti,
            zodiac,
            default_time_zone,
            visibility,
            learning_goal,
            communication_style,
            commitment_level,
            bio,
            first_name,
            last_name,
            preferred_partner_gender
        );
        return res.status(200).json({
            errorCode: userData.errCode,
            message: userData.errMessage,
            user: userData.user ? userData.user : {},
        });
    } catch (err) {
        console.error("handleProfileUpdate:", err);
        return res.status(500).json({
            errorCode: 1,
            message: err.message || "Profile update failed (server error).",
        });
    }
};

let handleDataPopulation = async (req, res) => {
    let languages = ["English", "Korean"];
    let genders = ["Male", "Female", "Other"];
    let professions = ["Education", "Engineering", "Retail", "Finance", "Law", "Medicine", "Scientist", "Marketing"];
    let mbtis = ["INTJ", "INFJ", "ISTJ", "ISTP", "INTP", "INFP", "ISFJ", "ISFP", "ENTJ", "ENFJ", "ESTJ", "ESTP", "ENTP", "ENFP", "ESFJ", "ESFP"];
    let zodiacs = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Capricorn", "Aquarius", "Pisces"];
    let visibilities = ["Show", "Hide"];
    let proficiencies = ["Beginner", "Elementary", "Intermediate", "Proficient", "Fluent"];
    for (let i=0; i<100; i++) {
        let fName = "SampleUser_" + i
        let lName = "SampleUser_" + i
        let email = "DummyDataEmail_" + i
        let pass = "Password"
        let random_index = Math.floor(Math.random() * 2);
        let native = languages[random_index];
        let target = languages[((random_index+1)%2)];
        let age = 18 + Math.floor(Math.random() * 18);
        let gender = genders[Math.floor(Math.random() * 3)];
        let profession = professions[Math.floor(Math.random() * 6)];
        let zodiac = zodiacs[Math.floor(Math.random() * 12)];
        let default_time_zone = "UTC";
        let mbti = mbtis[Math.floor(Math.random() * 16)];
        let visibility = visibilities[Math.floor(Math.random() * 2)];
        let proficiency = proficiencies[Math.floor(Math.random() * 5)];
        await userService.handleDataPopulation(fName, lName, email, pass, native, target, age, gender, proficiency, profession, mbti, zodiac, default_time_zone, visibility)
    }
    // It used to never respond (task 082). A failure reaches the router's error handler.
    return res.status(201).json({ message: 'Sample users created', created: 100 });
}

// GET /api/getUser/:userId. The owner gets their account row (no password); anyone else only the
// public fields, never the email. A hidden profile is 404 for others (task 077, D6KELE-77).
let handleGetUser = async (req, res) => {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ message: 'Missing or invalid userId parameter', code: 'VALIDATION_ERROR' });
    }
    try {
        const result = await userService.getUserAccountForViewer(userId, req.user?.id);
        if (result.status !== 'ok') {
            return res.status(404).json({ message: 'User not found', code: 'NOT_FOUND' });
        }
        return res.status(200).json(result.account);
    } catch (err) {
        console.error('Error retrieving user account:', err);
        return res.status(500).json({ message: 'Internal server error' });
    }
}

let handleTranslator = async (req, res) => {
    let en = req.body.en;
    let ko = req.body.ko;
    let userData = await userService.handleTranslator(en, ko);
    console.log(userData);
    return res.status(200).json({
        errorCode: userData.errCode,
        message: userData.errMessage,
        user: userData.user? userData.user : {}
    });
}

let handleLogout = async (req, res) => {
    const sessionUserId = req.session?.userId;
    try {
        if (sessionUserId) {
            await userService.handleUserLogout(sessionUserId);
        }
    } catch (e) {
        console.error('Logout error (non-fatal):', e.message);
    }
    await endUserSession(req, res);
    return res.status(200).json({
        errorCode: 0,
        message: 'Logged out',
    });
}

// GET /api/auth/me: who the session belongs to, or 401.
let handleAuthMe = async (req, res) => {
    const sessionUserId = req.session?.userId;
    if (!sessionUserId) {
        return res.status(401).json({ code: 'UNAUTHENTICATED', message: 'Not logged in' });
    }
    try {
        const user = await userService.getUserInfoById(sessionUserId);
        if (!user || !user.id) {
            // Account was deleted after the session was created.
            await endUserSession(req, res);
            return res.status(401).json({ code: 'UNAUTHENTICATED', message: 'Not logged in' });
        }
        return res.status(200).json({ id: Number(sessionUserId), user });
    } catch (err) {
        console.error("handleAuthMe:", err);
        return res.status(500).json({ message: err.message || 'Server error' });
    }
}

const userController = {
    handleLogin: handleLogin,
    handleRegister: handleRegister,
    handleProfileCreation: handleProfileCreation,
    handleProfileUpdate: handleProfileUpdate,
    handleGetUser : handleGetUser,
    handleTranslator : handleTranslator,
    handleDataPopulation : handleDataPopulation,
    handleLogout : handleLogout,
    handleAuthMe : handleAuthMe
};
export default userController;