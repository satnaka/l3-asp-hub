import {handleCursorsRequest} from '../../server/cursors-api.js';

export const onRequest = ({request,env}) => handleCursorsRequest(request,env);
