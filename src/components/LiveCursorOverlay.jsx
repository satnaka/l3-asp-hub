import {createPortal} from 'react-dom';
import {LiveCursorLabel} from './beui/premium/bento-showcase/live-cursors-tile';
import {visibleCursorPeers} from '../domain/liveCursors.js';
import {useLiveCursors} from './useLiveCursors.js';
import './LiveCursorOverlay.css';

export default function LiveCursorOverlay({user, page}) {
  const {self, peers, ownRef} = useLiveCursors(user, page);
  const own = self?.id === user?.id ? self : null;
  const visible = visibleCursorPeers(peers, page, user?.id);
  return createPortal(
    <div className="live-cursor-overlay" aria-hidden="true" data-testid="live-cursor-overlay">
      {visible.map(cursor => (
        <div key={cursor.user.id} className="live-cursor-position is-remote"
          data-user-id={cursor.user.id} data-flip-x={cursor.x > .78} data-flip-y={cursor.y > .9}
          style={{transform: `translate3d(${cursor.x * 100}vw, ${cursor.y * 100}vh, 0)`}}>
          <LiveCursorLabel displayName={cursor.user.displayName} color={cursor.user.color}/>
        </div>
      ))}
      {own && <div ref={ownRef} className="live-cursor-position is-own" data-user-id={own.id}>
        <LiveCursorLabel displayName={own.displayName} color={own.color} showPointer={false}/>
      </div>}
    </div>, document.body,
  );
}
