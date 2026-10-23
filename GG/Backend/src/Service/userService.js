import db, { sequelize } from '../models/index.js';
import bcrypt from 'bcryptjs';
import { normalizeCommitmentLevel } from './profileValidation.js';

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
let handleUserLogin = (email, password) => {
    return new Promise(async (resolve, reject) => {
        try{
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
                        userData.errCode = 3;
                        userData.errMessage = errorMessage;
                    }
                }else {
                    userData.errCode = 2;
                    userData.errMessage = errorMessage;
                }
            }else {
                userData.errCode = 1;
                userData.errMessage = errorMessage;
            }
            resolve(userData);
        }catch(e){
            reject(e)
        }
    })
}

let handleUserRegister = (firstName, lastName, email, password, save) => {
    return new Promise(async (resolve, reject) => {
        try{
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
            resolve(userData);
    
        }catch(e){
            reject(e)
        }
    })
}


let checkUserEmail = (userEmail) => {
    return new Promise (async (resolve, reject) => {
        //findOne() --> return undefine if no user found
        try{
            let user = await db.UserAccount.findOne({
                where: {email : userEmail}
            })
            console.log(userEmail)
            if (user){
                resolve(true)
            }else {
                resolve(false)
            }
        }catch(e){
            reject(e);
        }
    })
}

let handleProfileCreation = (id, native_language, target_language, target_language_proficiency, age, gender, profession, mbti, zodiac, default_time_zone, visibility, learning_goal, communication_style, commitment_level, bio, save) => {
    return new Promise(async (resolve, reject) => {
        try{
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
            resolve(userData);
        }catch(e){
            reject(e)
        }
    })
}

let handleProfileUpdate = (id, native_language, target_language, target_language_proficiency, age, gender, profession, mbti, zodiac, default_time_zone, visibility, learning_goal, communication_style, commitment_level, bio, first_name, last_name) => {
    return new Promise(async (resolve, reject) => {
        try {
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
            resolve(userData);
        } catch (e) {
            reject(e);
        }
    });
};
 

let handleDataPopulation = (fName, lName, email, pass, native, target, age, gender, proficiency, profession, mbti, zodiac, default_time_zone, visibility) => {
    return new Promise(async (resolve, reject) => {
        try{
            //await db.UserAccount.truncate()
            //await db.UserProfile.truncate()
            let userData = {};
            let account = await handleUserRegister(fName, lName, email, pass, true)
            let id = account.id
            console.log("id from account is: ", id)
            let profile = await handleProfileCreation(id, native, target, proficiency, age, gender, profession, mbti, zodiac, default_time_zone, visibility, undefined, undefined, undefined, undefined, true)
            console.log("hi");
            userData.errCode = 0;
            userData.errMessage = 'Data Successfully Populated!';
            resolve(userData);
        }catch(e){
            reject(e)
        }
    })
}

let getUserInfoById = (userId) => {
    return new Promise (async (resolve, reject) => {
        try{
            console.log("Third Check")
            let user = await db.UserAccount.findOne({
                where: {id: userId},
                attributes: { exclude: ['password'] }
            })
            console.log(userId)
            if (user){
                resolve(user);
            }else {
                resolve([]);
            }
        }catch(e){
            reject(e);
        }
    })
}

let getProfileById = (userId) => {
    return new Promise (async (resolve, reject) => {
        try{
            console.log("Fifth Check")
            let user = await db.UserProfile.findOne({
                where: {id: userId},
                include: [
                    { model: db.Interest, through: { attributes: [] } },
                    { model: db.UserAvailability }
                ]
            })
            console.log(userId)
            if (user){
                resolve(user);
            }else {
                resolve([]);
            }
        }catch(e){
            reject(e);
        }
    })
}

let handleTranslator = (en, ko) => {
    return new Promise (async (resolve, reject) => {
        try {
            let userTranslation = await db.UserTranslations.create({
                en: en,
                ko: ko
            });
            console.log("translation");
        } catch(e) {
            reject(e);
        }
    })
}

let handleUserLogout = (id) => {
    return new Promise(async (resolve, reject) => {
        let userData = {};
        try {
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
            resolve(userData)
        } catch(e) {
            reject(e)
        }
    })
}

const userService = {
    handleUserLogin,
    checkUserEmail,
    handleUserRegister,
    handleProfileCreation,
    handleProfileUpdate,
    getUserInfoById,
    handleTranslator,
    getProfileById,
    handleDataPopulation,
    handleUserLogout
  };
  
  export default userService;
