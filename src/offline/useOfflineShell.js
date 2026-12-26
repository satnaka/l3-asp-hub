import {useEffect,useState} from 'react';

function verify(worker, build) {
  return new Promise(resolve => {
    const {port1,port2} = new MessageChannel();
    const done = value => { clearTimeout(timer);port1.close();resolve(value); };
    const timer = setTimeout(() => done('missing'),4000);
    port1.onmessage = ({data}) => done(!data?.complete ? 'missing' : data.version === build ? 'ready' : 'updated');
    worker.postMessage('check-offline',[port2]);
  });
}

export function useOfflineShell() {
  const [state,setState] = useState('checking');
  useEffect(() => {
    const service = navigator.serviceWorker;
    const build = document.querySelector('meta[name="asp-build"]')?.content;
    if (!service || !build) { setState('missing'); return; }
    let stopped = false, sequence = 0;
    async function check() {
      const current = ++sequence;
      let result = 'missing';
      try { if (service.controller) result = await verify(service.controller,build); } catch { /* unavailable */ }
      if (!stopped && sequence === current) setState(result);
    }
    async function register() {
      // Reopening without a network may reject registration even though an
      // already installed worker controls this page.
      if (service.controller) check();
      try {
        const reg = await service.register('/sw.js',{updateViaCache:'none'});
        if (reg.installing) reg.installing.addEventListener('statechange',event => {
          if (['activated','redundant'].includes(event.target.state)) check();
        });
        if (service.controller || !reg.installing) check();
      } catch { check(); }
    }
    service.addEventListener('controllerchange',check);
    window.addEventListener('online',register);
    window.addEventListener('focus',check);
    window.addEventListener('offline',check);
    register();
    return () => {
      stopped = true;
      service.removeEventListener('controllerchange',check);
      window.removeEventListener('online',register);
      window.removeEventListener('focus',check);
      window.removeEventListener('offline',check);
    };
  },[]);
  return state;
}
