import db from '../models/index.js';
import { withoutPrivateFields } from './profilePrivacy.js';

let checkFriends = async (user_native, user_target, user_id) => {
    console.log("seventh check")
    console.log("user_native: ", user_native)
    let profiles = await db.UserProfile.findAll({
        where: {native_language : user_target},
        order: [['id', 'ASC']],
        include: [{ model: db.Interest, through: { attributes: [] } }]
    })
    console.log("eighth check")
    console.log(profiles.length, " users found")
    let user = await db.UserProfile.findOne({
        where : {id : user_id},
        include: [{ model: db.Interest, through: { attributes: [] } }]
    })
    let scores = [];
    let matches = [];
    let accounts = [];
    for (let i = 0; i < profiles.length; i++) {
        let profile = profiles[i]
        //console.log("Id: ", profiles[i].id)
        let account = await db.UserAccount.findOne({
            where: {id: profiles[i].id}
        })
        accounts.push(account);
        const userInterestNames = (user.Interests || []).map(i => i.interest_name)
        const profileInterestNames = (profile.Interests || []).map(i => i.interest_name)
        const shared = profileInterestNames.filter(n => userInterestNames.includes(n))
        let score = 6*(+ (profile.gender == user.gender)) + 5*(+ (profile.profession == user.profession)) + 2*shared.length - 0.3*(Math.abs(user.age-profile.age));
        if (user.learning_goal && profile.learning_goal && user.learning_goal === profile.learning_goal) {
            score += 4;
        }
        if (user.communication_style && profile.communication_style && user.communication_style === profile.communication_style) {
            score += 4;
        }
        const uc = user.commitment_level;
        const pc = profile.commitment_level;
        if (uc != null && uc !== '' && pc != null && pc !== '') {
            const u = Number(uc);
            const p = Number(pc);
            if (u === p) score += 35;
            else score += Math.max(0, 10 - Math.abs(u - p) * 2);
        }
        scores.push(score);
        /* console.log("Name: ", account.firstName, " ", account.lastName)
        console.log("Age: ", profiles[i].age)
        console.log("Gender: ", profiles[i].gender)
        console.log("Profession: ", profiles[i].profession)
        console.log("\n") */
    }
    let scorescopy = [...scores];
    let sortedscores = scorescopy.sort();
    let bestscores = sortedscores.slice(Math.max(sortedscores.length - 5, 1));
    for (let j = 4; j>= 0; j--) {
        let index = scores.indexOf(bestscores[j]);
        let fullName = accounts[index].firstName + " " + accounts[index].lastName;
        matches.push([fullName, withoutPrivateFields(profiles[index].dataValues)]);
    }
    //return (user)
    //console.log(matches)
    return matches;
}



const matchingService = {checkFriends};
export default matchingService;

//above code will return all instances

//maybe use findByPk to get a single entry using a primary key?
    // this can be incremented to go throught the entire table

    // let checkFriends = (id, native_language, target_language) => {
    //     return new Promise (async (resolve, reject) => {
    //         try{
    //             let array = []
    //             let user = await db.UserProfile.findByPk({
    //                 where: {id : id, native_language : target_language, target_language : native_language},
    //                 order: {limit: 5}
    //             })
    //             array.push(this.getDataValue('firstName'));
    //             console.log(user)
    //             if (user){
    //                 resolve(true)
    //             }else {
    //                 resolve(false)
    //             }
    //         }catch(e){
    //             reject(e);
    //         }
    //     })
    // }