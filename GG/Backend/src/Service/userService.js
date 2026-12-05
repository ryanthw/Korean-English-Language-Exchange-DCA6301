import db, { sequelize } from '../models/index.js';
import bcrypt from 'bcryptjs';
import { normalizeCommitmentLevel, normalizePreferredPartnerGender } from './profileValidation.js';
import { isHidden, publicAccount } from './profilePrivacy.js';

let user_id = null
const errorMessage = "Invalid username or password!";

function isMissingBioColumnError(err) {
    let e = err;
    for (let i = 0; i < 8 && e; i++) {
        const msg = String(e.message || e.sqlMessage || e.sql || '');
        if (/\bbio\b/i.test(msg) && /unknown column|field list|ER_BAD_FIELD_ERROR|1054/i.test(msg)) {
            return true;
        }
        if ((e.code === 'ER_BAD_FIELD_ERROR' || e.errno === 1054) && /\bbio\b/i.test(msg)) {
            return true;
        }
        e = e.parent || e.original || e.cause;
    }
    return false;
}

/** If true, `UserProfile.bio` exists (cached). Absence of cache means “unknown / re-check”. */
let userProfileBioColumnKnownTrue = false;
async function userProfileBioColumnExists() {
    if (userProfileBioColumnKnownTrue) return true;
    try {
        const tableRef = db.UserProfile.getTableName();
        const tableName = typeof tableRef === 'string' ? tableRef : tableRef.tableName;
        const variants = [...new Set([tableName, tableName.toLowerCase(), tableName.toUpperCase()])];
        const ph = variants.map(() => '?').join(',');
        const [rows] = await sequelize.query(
            `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME IN (${ph})
               AND COLUMN_NAME = 'bio'`,
            { replacements: variants }
        );
        const row = rows && rows[0];
        const c = row && (row.c ?? row.C);
        const exists = Number(c) > 0;
        if (exists) userProfileBioColumnKnownTrue = true;
        return exists;
    } catch {
        return false;
    }
}
// Every failed login (unknown email, wrong password, row deleted mid-login) gets the same
// errCode and message, so the response doesn't reveal which emails have accounts (D6KELE-118).
// Response time still differs, because bcrypt only runs for a known email; registration's
// "User already exists" also reveals it. Both stay as they are (task 085 decision).
const loginFailure = () => ({ errCode: 1, errMessage: errorMessage });

let handleUserLogin = async (email, password) => {
    let userData = {};
    let isExist = await checkUserEmail(email);
    if (isExist){
        //use already exists
        //Then, compare password
        //1. Check again if later there someone delete that user in the database after we check
        let UserAccount = await db.UserAccount.findOne({
            where: {email: email}
        });
        if (UserAccount){
            //Compare password, using bycrypt lib
            let check = await bcrypt.compareSync(password, UserAccount.password);
            if (check){
                userData.errCode = 0;
                userData.errMessage = 'Correct username and password'
                userData.UserAccount = UserAccount;
                user_id = UserAccount['dataValues']['id']
                userData.id =  user_id
                UserAccount.loggedIn = true;
                await UserAccount.save();
                userData.loggedIn = true;
                console.log(user_id)
            } else {
                Object.assign(userData, loginFailure());
            }
        }else {
            Object.assign(userData, loginFailure());
        }
    }else {
        Object.assign(userData, loginFailure());
    }
    return userData;
}

let handleUserRegister = async (firstName, lastName, email, password, save) => {
    // Return obj to Controller and the Controller will response to the user
    let userData = {};
    let isExist = await checkUserEmail(email);
    if (isExist){
        console.log("Email taken")
        //user already exists
        //Then, compare password
        //1. Check again if later there someone delete that user in the database after we check
        userData.errCode = 1;
        userData.errMessage = 'User already exists';
    }
    else {
        /*userDate object {
        errCode: 1
        errMessage: "username not exist"
        }
        */
        const salt = bcrypt.genSaltSync(10);
        const hash = bcrypt.hashSync(password, salt);
        let UserAccount = await db.UserAccount.build({
            email: email,
            password: hash,
            firstName: firstName,
            lastName: lastName,
            createdAt: new Date(),
            updatedAt: new Date(),
            loggedIn: true
        });
        if (save) {
            await UserAccount.save()
        }
        //console.log("tenth check")
        console.log("name: ", UserAccount.firstName)
        //console.log("id: ", UserAccount.id);
        userData.errCode = 0;
        userData.errMessage = 'Successfully Registered';
        //user_id = UserAccount['dataValues']['id']
        let user_id = UserAccount.get('id')
        console.log("id: ", user_id);
        userData.id = user_id
        }
    return userData;

}


let checkUserEmail = async (userEmail) => {
    //findOne() --> return undefine if no user found
    let user = await db.UserAccount.findOne({
        where: {email : userEmail}
    })
    console.log(userEmail)
    if (user){
        return true;
    }else {
        return false;
    }
}

let handleProfileCreation = async (id, native_language, target_language, target_language_proficiency, age, gender, profession, mbti, zodiac, default_time_zone, visibility, learning_goal, communication_style, commitment_level, bio, save, preferred_partner_gender) => {
    let userData = {};
    console.log("id passed to user service is: ", id)
    const lg = learning_goal != null && String(learning_goal).trim() !== '' ? String(learning_goal).trim() : null;
    const cs = communication_style != null && String(communication_style).trim() !== '' ? String(communication_style).trim() : null;
    const clRaw =
        commitment_level !== undefined && commitment_level !== null && commitment_level !== ''
            ? commitment_level
            : null;
    const profileFields = {
        id: id,
        native_language: native_language,
        target_language: target_language,
        target_language_proficiency: target_language_proficiency,
        age: age,
        gender: gender,
        profession: profession,
        mbti: mbti,
        zodiac: zodiac,
        default_time_zone: default_time_zone,
        visibility: visibility,
        commitment_level: normalizeCommitmentLevel(clRaw, 3),
    };
    if (lg != null) profileFields.learning_goal = lg;
    if (cs != null) profileFields.communication_style = cs;
    if (bio != null && String(bio).trim() !== '') {
        profileFields.bio = String(bio).trim().slice(0, 2000);
    }
    if (profileFields.bio != null && !(await userProfileBioColumnExists())) {
        delete profileFields.bio;
    }
    let userProfile = await db.UserProfile.findByPk(id);
    // Omitted: NULL for a new profile, unchanged if the profile already exists (task 027).
    profileFields.preferred_partner_gender = normalizePreferredPartnerGender(
        preferred_partner_gender,
        userProfile?.preferred_partner_gender ?? null
    );
    if (save) {
        try {
            if (userProfile) {
                await userProfile.update(profileFields);
            } else {
                userProfile = await db.UserProfile.create(profileFields);
            }
        } catch (e) {
            // Backward compatibility for DBs that don't have UserProfile.bio yet.
            if (!isMissingBioColumnError(e)) throw e;
            const fallbackFields = { ...profileFields };
            delete fallbackFields.bio;
            if (userProfile) {
                await userProfile.update(fallbackFields);
            } else {
                userProfile = await db.UserProfile.create(fallbackFields);
            }
        }
    } else if (!userProfile) {
        userProfile = db.UserProfile.build(profileFields);
    }
    console.log("Id passed to profile is: ", userProfile.id)
    console.log(userProfile);
    userData.errCode = 0;
    userData.errMessage = 'Profile Successfully Created!';
    return userData;
}

let handleProfileUpdate = async (id, native_language, target_language, target_language_proficiency, age, gender, profession, mbti, zodiac, default_time_zone, visibility, learning_goal, communication_style, commitment_level, bio, first_name, last_name, preferred_partner_gender) => {
    let userData = {};
    console.log("Updating profile for user ID:", id);
    const existing = await db.UserProfile.findOne({ where: { id } });
    const keepIfEmpty = (incoming, current) => {
        if (incoming === undefined || incoming === null) return current ?? null;
        if (typeof incoming === 'string' && incoming.trim() === '') return current ?? null;
        return incoming;
    };
    const keepIfEmptyNumber = (incoming, current) => {
        if (incoming === undefined || incoming === null || incoming === '') return current ?? null;
        const n = typeof incoming === 'number' ? incoming : parseInt(String(incoming), 10);
        if (Number.isNaN(n)) return current ?? null;
        return n;
    };
    const trimOrKeep = (incoming, current) => {
        if (incoming === undefined || incoming === null) return current ?? null;
        if (typeof incoming === 'string' && incoming.trim() === '') return current ?? null;
        if (typeof incoming === 'string') return incoming.trim();
        return incoming;
    };

    const nextCommitment =
        commitment_level === undefined || commitment_level === null || commitment_level === ''
            ? keepIfEmptyNumber(commitment_level, existing?.commitment_level)
            : normalizeCommitmentLevel(commitment_level, existing?.commitment_level ?? 3);

    const upsertFields = {
        id: id,
        native_language: keepIfEmpty(native_language, existing?.native_language),
        target_language: keepIfEmpty(target_language, existing?.target_language),
        target_language_proficiency: keepIfEmpty(target_language_proficiency, existing?.target_language_proficiency),
        age: keepIfEmpty(age, existing?.age),
        gender: keepIfEmpty(gender, existing?.gender),
        profession: keepIfEmpty(profession, existing?.profession),
        mbti: keepIfEmpty(mbti, existing?.mbti),
        zodiac: keepIfEmpty(zodiac, existing?.zodiac),
        default_time_zone: keepIfEmpty(default_time_zone, existing?.default_time_zone || 'UTC'),
        visibility: keepIfEmpty(visibility, existing?.visibility),
        learning_goal: trimOrKeep(learning_goal, existing?.learning_goal),
        communication_style: trimOrKeep(communication_style, existing?.communication_style),
        commitment_level:
            nextCommitment ??
            normalizeCommitmentLevel(null, 3),
        // Omitted keeps the stored value; null, '' or "No preference" clears it (task 027).
        preferred_partner_gender: normalizePreferredPartnerGender(
            preferred_partner_gender,
            existing?.preferred_partner_gender ?? null
        ),
        bio:
            bio === undefined || bio === null
                ? existing?.bio
                : String(bio).trim() === ''
                  ? null
                  : String(bio).trim().slice(0, 2000),
    };

    if (upsertFields.bio != null && !(await userProfileBioColumnExists())) {
        delete upsertFields.bio;
    }

    try {
        await db.UserProfile.upsert(upsertFields);
    } catch (e) {
        if (!isMissingBioColumnError(e)) throw e;
        const fallbackFields = { ...upsertFields };
        delete fallbackFields.bio;
        await db.UserProfile.upsert(fallbackFields);
    }

    if (first_name !== undefined || last_name !== undefined) {
        const account = await db.UserAccount.findByPk(id);
        if (account) {
            const nextFirst =
                first_name !== undefined
                    ? String(first_name).trim().slice(0, 120)
                    : account.firstName;
            const nextLast =
                last_name !== undefined
                    ? String(last_name).trim().slice(0, 120)
                    : account.lastName;
            await account.update({
                firstName: nextFirst || account.firstName,
                lastName: nextLast || account.lastName,
            });
        }
    }

    userData.errCode = 0;
    userData.errMessage = 'Profile successfully updated!';
    return userData;
};
 

let handleDataPopulation = async (fName, lName, email, pass, native, target, age, gender, proficiency, profession, mbti, zodiac, default_time_zone, visibility) => {
    //await db.UserAccount.truncate()
    //await db.UserProfile.truncate()
    let userData = {};
    let account = await handleUserRegister(fName, lName, email, pass, true)
    let id = account.id
    console.log("id from account is: ", id)
    await handleProfileCreation(id, native, target, proficiency, age, gender, profession, mbti, zodiac, default_time_zone, visibility, undefined, undefined, undefined, undefined, true)
    console.log("hi");
    userData.errCode = 0;
    userData.errMessage = 'Data Successfully Populated!';
    return userData;
}

let getUserInfoById = async (userId) => {
    console.log("Third Check")
    let user = await db.UserAccount.findOne({
        where: {id: userId},
        attributes: { exclude: ['password'] }
    })
    console.log(userId)
    if (user){
        return user;
    }else {
        return [];
    }
}

/**
 * GET /api/getUser/:userId as `viewerId` may see it (task 077, D6KELE-77): the owner gets their
 * account row without the password, anyone else only PUBLIC_ACCOUNT_FIELDS. Another user whose
 * profile is hidden looks missing, as in getUserProfile (task 044). No UserProfile row counts as Show.
 */
let getUserAccountForViewer = async (userId, viewerId) => {
    const account = await db.UserAccount.findOne({
        where: { id: userId },
        attributes: { exclude: ['password'] }
    });
    if (!account) return { status: 'notFound' };
    if (viewerId != null && Number(viewerId) === Number(userId)) return { status: 'ok', account };
    const profile = await db.UserProfile.findByPk(userId, { attributes: ['visibility'], raw: true });
    if (isHidden(profile)) return { status: 'notFound' };
    return { status: 'ok', account: publicAccount(account) };
}

let handleTranslator = async (en, ko) => {
    await db.UserTranslations.create({
        en: en,
        ko: ko
    });
    console.log("translation");
    // The controller reads errCode/errMessage. This used to never settle, so POST /Translator hung.
    return { errCode: 0, errMessage: 'Translation saved' };
}

let handleUserLogout = async (id) => {
    let userData = {};
    let UserAccount = await db.UserAccount.findOne({
        where: {id: id}
    });
    if (UserAccount) {
        userData.errCode = 0
        userData.UserAccount = UserAccount
        user_id = UserAccount['dataValues']['id']
        userData.id = user_id
        UserAccount.loggedIn = false
        await UserAccount.save()
        userData.loggedIn = false
        console.log('Log out ' + user_id)
    }
    return userData;
}

const userService = {
    handleUserLogin,
    checkUserEmail,
    handleUserRegister,
    handleProfileCreation,
    handleProfileUpdate,
    getUserInfoById,
    getUserAccountForViewer,
    handleTranslator,
    handleDataPopulation,
    handleUserLogout
  };
  
  export default userService;
