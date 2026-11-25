/**
 * Process handlers of the API app that are not part of its shutdown, in their own module so
 * they can be installed on any process object. index.ts installs them on the real `process`;
 * tests install them on a fake one. Signals, uncaught exceptions and unhandled rejections are
 * handled by the API's process lifetime, which `startApi()` installs.
 */
export const installProcessHandlers = (proc: NodeJS.Process = process) => {
  proc.on("exit", (code) => {
    console.log("Process exited with code: ".concat(code as any));
  });
};
