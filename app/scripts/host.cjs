/* eslint-disable */
const os=require('os');os.hostname=()=>'shatir-pc';const u=os.userInfo;os.userInfo=(...a)=>({...u(...a),username:'user'});
