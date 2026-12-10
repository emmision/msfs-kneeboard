/* Single source of truth for the app version.
   Release steps: bump "version", set "date", add a line to the top of "changes".
   The service worker imports this file, so changing it also refreshes every phone's offline cache.
   "build" is filled in with the commit id by the deploy workflow. */
self.KB_VERSION = {
  version: '1.4.0',
  date: '2026-12-10',
  build: 'dev',
  changes: [
    { version: '1.4.0', date: '2026-12-10', notes: ['Version number, changelog and update notice in Settings', 'Aircraft pack versions shown in the aircraft list', 'Design pass: sentence-case labels, cleaner progress text'] },
    { version: '1.3.0', date: '2026-12-10', notes: ['Citation CJ4 (Working Title) pack', '737 MAX: APU check in Before start, takeoff trim source explained'] },
    { version: '1.2.0', date: '2026-12-10', notes: ['Focus never hidden behind bars, pressed feedback, better landscape layout'] },
    { version: '1.1.0', date: '2026-12-10', notes: ['Safer aircraft pack import and offline fallback'] },
    { version: '1.0.0', date: '2026-12-10', notes: ['First release with the Boeing 737 MAX 8 (Asobo) pack'] }
  ]
};
