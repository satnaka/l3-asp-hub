import {handleScenarioRequest} from '../../../../server/scenarios-api.js';
export const onRequest = ({request, env}) => handleScenarioRequest(request, env);
