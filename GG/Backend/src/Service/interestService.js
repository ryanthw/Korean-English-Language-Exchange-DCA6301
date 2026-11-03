import db from '../models/index.js';

let listInterests = async () => {
    const interests = await db.Interest.findAll({ order: [['interest_name', 'ASC']] });
    return interests;
}

let createInterest = async (interest_name) => {
    const [interest] = await db.Interest.findOrCreate({ where: { interest_name } });
    return interest;
}

const interestService = { listInterests, createInterest };
export default interestService;


