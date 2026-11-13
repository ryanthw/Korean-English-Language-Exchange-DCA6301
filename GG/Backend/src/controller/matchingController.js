import userService from '../Service/userService.js';

let handleGetUser = async (req, res) => {
  const userId = req.params.userId
  console.log("check id >>>", userId)
  if (userId) {
      let userData = await userService.getUserInfoById(userId)
      return res.send(userData)

  }else {
      return res.send("User not found !");
  }
}


const matchingController = {
  handleGetUser: handleGetUser
};
export default matchingController;