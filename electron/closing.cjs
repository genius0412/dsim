/**
 * WHEN THE WINDOW MAY CLOSE. It asks only when something would be lost, once per close, and never
 * when the system is shutting down or an update is installing.
 *
 *  - A LAN SERVER THIS APP RUNS dies with the app, so quitting while it runs asks (`mayQuit`).
 *  - A LIVE OR WAITING MATCH, or a room this window hosts, is the page's to know: it guards
 *    `beforeunload` (`askBeforeClose`, src/desktop.ts; `Matchmaking.tsx`). Electron shows nothing for
 *    that and simply does not close, so `will-prevent-unload` asks here (`mayUnload`).
 *
 * Pure apart from `ask`, which shows the box and answers true for Leave, so the smoke suite runs it.
 */
const BUTTONS = ['Leave', 'Stay'];

const HOSTING = {
  message: 'Stop hosting and leave?',
  detail: 'Your LAN server is still running. If you leave, it stops and everyone on it is disconnected.',
};
const MATCH = {
  message: 'Leave your match?',
  detail: 'You are in a match, waiting for one to start, or hosting a room. Leaving now gives it up.',
};

function closeGuard({ hosting, ask }) {
  // set once leaving is decided: everything after that is the app going down
  let leaving = false;
  return {
    letGo() {
      leaving = true;
    },
    /** it is not leaving after all: the update did not install */
    keep() {
      leaving = false;
    },
    /** the app is about to quit and take the LAN server with it */
    mayQuit() {
      if (leaving || !hosting()) return true;
      leaving = ask(HOSTING);
      return leaving;
    },
    /** the page asked not to be closed or reloaded */
    mayUnload() {
      return leaving || ask(MATCH);
    },
  };
}

module.exports = { closeGuard, BUTTONS, HOSTING, MATCH };
