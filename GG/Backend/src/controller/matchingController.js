import matchingService from '../Service/matchingService.js';
import userService from '../Service/userService.js';

 let handleMatchingFriends = async (req, res) => {
    console.log("Check B")
    let id = req.params.userId
    let userNative = req.params.userNative
    let userTarget = req.params.userTarget

   // Call handleUserLogin to have the value of userData
   console.log("Sixth Check")
   let userData = await matchingService.checkFriends(userNative, userTarget, id)
   /* console.log("Match: ", userData[0])
   userData.forEach(stat => {
     console.log(stat.id);
     let userFirstName = userService.getUserInfoById(stat.id)
     arrayOfName.push(userFirstName.firstName)
 });
    return arrayOfName  */
    console.log(userData)
    return res.send(userData)
}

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
  handleMatchingFriends: handleMatchingFriends,
  handleGetUser: handleGetUser
};
export default matchingController;