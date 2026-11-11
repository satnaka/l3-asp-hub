import {handleAuthRequest} from '../../../server/auth-api.js';
export const onRequest = ({request,env}) => handleAuthRequest(request,env);
